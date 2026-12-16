// The boss hatchlings: every boss egg (drop on defeat, crack, hatch with its own effects), the Pyrathrax /
// Gorgauth / Cinderwake / Skarnox / Wither Lord pups (growth stages, follow / stay / call through the Bond Horn menu,
// their abilities hit foes and spare friends, walking + swimming rides with the horn ability, the Wither Lord pup's
// hovering flight - rise, sink, steer, never touching down, no fall on climbing off - and its wither immunity), the
// Soul Egg every Wither Lord kill leaves (the guardian, then a Hollow Crown re-summon), the never-hurt-a-friend
// guard, old ember hydras from older worlds, the codex pages, despawn / arena-guard safety and the registry
// (a new kind added with one registerHatchling() call hatches, bonds and uses its ability).
// Usage: node run_hatchlings.mjs   (build the pack first: cd ../build && python3 gen_pack.py)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// fixed random rolls: every run sees the same numbers
let seed = Number(process.env.SIM_SEED ?? 0x4a7c41);
Math.random = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const { setup } = await import('./harness.mjs');
const { mc, world, system, STATS, check, tickN, addPlayer, report, ow, tide, abyss } = await setup();
const ui = await import('@minecraft/server-ui');
const { ItemStack } = mc;
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'out');
const bp = (f) => path.join(here, 'bp', f);
const pet = await import(bp('pet.js'));
const hatch = await import(bp('hatchlings.js'));
const codex = await import(bp('codex.js'));
const guard = await import(bp('arena_guard.js'));
const { HATCH_DATA } = await import(bp('hatch_data.js'));
const { SOUL, SITES } = await import(bp('lib.js'));
const { kaijus } = await import(bp('kaiju_core.js'));
const WLM = await import(bp('witherlord.js'));
const soul = mc.__dims[SOUL];
const KEYS = ['pyrathrax', 'gorgauth', 'cinderwake', 'skarnox', 'witherlord'];
const NS = 'vorthanax';
const plain = (s) => String(s ?? '').replace(/§./g, '');
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const rpHas = (tex) => fs.existsSync(path.join(OUT, 'Vorthanax_RP', `${tex}.png`));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const records = (p) => JSON.parse(p.getDynamicProperty('vtxp:pets') ?? '{}');
const dmgBy = (e) => STATS.dmg.filter((d) => d[3] === e.id);
const dmgTo = (typeId, by) => STATS.dmg.filter((d) => d[0] === typeId && (!by || d[3] === by.id));

// ------------------------------------------------------------ the pet side of the API (as the game would run it)
// the BP entity files drive the component groups; tameable + rideable are modelled for every registered pet type
const ENT = {};
for (const f of fs.readdirSync(path.join(OUT, 'Vorthanax_BP', 'entities'))) {
  const j = json(path.join(OUT, 'Vorthanax_BP', 'entities', f))['minecraft:entity'];
  ENT[j.description.identifier] = j;
}
const E = mc.Entity.prototype;
const getC = E.getComponent;
const trig = E.triggerEvent;
function applyEvent(e, ev) {
  const d = ENT[e.typeId]?.events?.[ev];
  if (!d) return;
  for (const g of d.add?.component_groups ?? []) e._groups.add(g.replace(`${NS}:`, ''));
  for (const g of d.remove?.component_groups ?? []) e._groups.delete(g.replace(`${NS}:`, ''));
  for (const st of ['baby', 'juvenile', 'adult']) {
    const h = ENT[e.typeId].component_groups?.[`${NS}:${st}`]?.['minecraft:health'];
    if (e._groups.has(st) && h && e._max !== h.max) { e._max = h.max; e._hp = h.max; }
  }
}
function groups(e) {
  if (!e._groups) { e._groups = new Set(); applyEvent(e, 'minecraft:entity_spawned'); }
  return e._groups;
}
E.triggerEvent = function (ev) {
  trig.call(this, ev);
  if (!pet.isPetType(this.typeId)) return;
  groups(this);
  this._events = (this._events || []).concat([ev]);
  applyEvent(this, ev);
};
E.getComponent = function (c) {
  if (!pet.isPetType(this.typeId)) return getC.call(this, c);
  const e = this;
  groups(e);
  if (c === 'minecraft:tameable') {
    return { get isTamed() { return !!e._owner; }, get tamedToPlayerId() { return e._owner?.id; }, get tamedToPlayer() { return e._owner; },
      tame(p) { e._owner = p; return true; } };
  }
  if (c === 'minecraft:rideable') {
    const adultRide = ENT[e.typeId] ? !!ENT[e.typeId].component_groups?.[`${NS}:adult`]?.['minecraft:rideable'] && e._groups.has('adult') : true;
    if (!adultRide) return undefined;
    e._riders = e._riders || [];
    return { getRiders: () => e._riders.filter((r) => r.isValid), addRider(p) { if (e._riders.length) return false; e._riders.push(p); return true; },
      ejectRider(p) { e._riders = e._riders.filter((r) => r !== p); }, ejectRiders() { e._riders = []; } };
  }
  return getC.call(this, c);
};
// riders sit on their mount (no fall distance of their own); a ridden pet whose physics has gravity (its base
// components, or the last of its active groups that sets physics) falls 0.08 a tick on top of what the script asks
// (0.02 in water); pets on the ground slow down (the mock has no friction of its own)
const gravityOn = (e) => {
  const d = ENT[e.typeId];
  if (!d) return true;
  let g = d.components?.['minecraft:physics']?.has_gravity ?? true;
  for (const [name, grp] of Object.entries(d.component_groups ?? {})) {
    if (grp['minecraft:physics'] && groups(e).has(name.replace(`${NS}:`, ''))) g = grp['minecraft:physics'].has_gravity !== false;
  }
  return g;
};
const step0 = system._step.bind(system);
system._step = function () {
  step0();
  for (const d of [ow, tide, abyss, soul]) {
    for (const e of d._all()) {
      if (!pet.isPetType(e.typeId)) continue;
      const riders = (e._riders || []).filter((r) => r.isValid);
      if (riders.length) {
        for (const r of riders) { r.location = { x: e.location.x, y: e.location.y + 1.5, z: e.location.z }; r._vel = { ...e._vel }; r._fall = 0; }
        const wet = d.getBlock(e.location)?.typeId === 'minecraft:water';
        if (gravityOn(e)) e._vel = { x: e._vel.x, y: e._vel.y - (wet ? 0.02 : 0.08), z: e._vel.z };
      } else e._vel = { x: e._vel.x * 0.5, y: e._vel.y * 0.5, z: e._vel.z * 0.5 };
    }
  }
};
const recordBars = (p) => { p._bars = []; p.onScreenDisplay.setActionBar = (t) => p._bars.push(plain(t)); };
const use = (p, id) => { const it = new ItemStack(id, 1); p._slots.Mainhand = it; world.afterEvents.itemUse.fire({ source: p, itemStack: it }); };
const HORN = `${NS}:bond_horn`;
async function menu(p, ...answers) {
  const n0 = ui.UI_LOG.length;
  ui.ANSWERS.push(...answers);
  use(p, HORN);
  await tickN(4);
  return ui.UI_LOG.slice(n0);
}
const mob = (dim, type, loc, fam = ['monster', 'mob']) => { const e = dim.spawnEntity(type, loc); e.families = fam; return e; };
const fireGuard = (src, hurt) => {
  const ev = { hurtEntity: hurt, damage: 5, damageSource: { cause: 'entityAttack', damagingEntity: src }, cancel: false };
  world.beforeEvents.entityHurt.fire(ev, hurt.typeId);
  return ev.cancel;
};

// ------------------------------------------------------------ 0. startup: the egg block component
let eggComp;
system.beforeEvents.startup.fire({
  customCommandRegistry: { registerCommand: () => {}, registerEnum: () => {} },
  blockComponentRegistry: { registerCustomComponent: (n, d) => { if (n === `${NS}:hydra_egg`) eggComp = d; } },
  itemComponentRegistry: { registerCustomComponent: () => {} },
});
check(!!eggComp, 'the egg custom component is registered (every egg block uses it)');
/** an egg block as the custom component sees it (crack state + permutation) */
function eggBlock(dim, loc, typeId) {
  dim.getBlock(loc).setType(typeId);
  const b = {
    typeId, location: loc, dimension: dim, _crack: 0,
    get permutation() { return { getState: () => b._crack, withState: (s, v) => ({ v }) }; },
    setPermutation(pm) { b._crack = pm.v; },
    setType(t) { b.typeId = t; dim.getBlock(loc).setType(t); },
  };
  return b;
}

// ------------------------------------------------------------ 1. the registry + the generated files
const kinds = pet.hatchlingKinds();
check(['vorthanax', ...KEYS].every((k) => kinds.some((K) => K.key === k)), `the registry holds the hydra + five boss hatchlings (${kinds.map((k) => k.key).join(', ')})`);
for (const k of KEYS) {
  const K = pet.hatchlingKind(k);
  const D = HATCH_DATA[k];
  const ent = ENT[D.entity];
  const C = ent?.components ?? {};
  const G = ent?.component_groups ?? {};
  const egg = D.egg.split(':')[1];
  const blk = json(path.join(OUT, 'Vorthanax_BP', 'blocks', `${NS}_${egg}.json`))['minecraft:block'];
  const rp = json(path.join(OUT, 'Vorthanax_RP', 'entity', `${NS}_pet_${k}.entity.json`))['minecraft:client_entity'].description;
  const lang = fs.readFileSync(path.join(OUT, 'Vorthanax_RP', 'texts', 'en_US.lang'), 'utf8');
  check(K.type === D.entity && K.egg === D.egg && typeof K.ability?.use === 'function' && (k === 'witherlord') === (K.ride === 'fly'),
    `${k}: registered (${K.type}, egg ${K.egg}, ability ${K.ability?.name}, rides: ${K.ride})`);
  check(!!ent && !!C['minecraft:persistent'] && C['minecraft:type_family']?.family.includes('vorthanax_pet')
    && C['minecraft:tameable']?.tame_items === K.tameItem && !!G[`${NS}:adult`]?.['minecraft:rideable']
    && ['baby', 'juvenile', 'adult'].every((s) => G[`${NS}:${s}`]?.['minecraft:health']),
    `${k}: entity is persistent (never despawns), a vorthanax_pet, tamed with ${K.tameItem}, 3 stages, rideable adult`);
  const ai = G[`${NS}:ai`] ?? {};
  const filt = JSON.stringify(ai['minecraft:behavior.hurt_by_target']?.entity_types ?? '');
  check(!!ai['minecraft:behavior.follow_owner'] && ['player', 'villager', 'vorthanax_pet', 'irongolem', 'is_tamed'].every((f) => filt.includes(f))
    && JSON.stringify(ai['minecraft:behavior.owner_hurt_target']?.entity_types ?? '').includes('player'),
    `${k}: follows its owner; its targeting AI never picks players, villagers, golems, pets or tamed mobs`);
  check(blk?.components?.[`${NS}:hydra_egg`] !== undefined && blk.description.states?.[`${NS}:crack`]?.length === 4
    && blk.components['minecraft:geometry'] === `geometry.${NS}.${egg}` && fs.existsSync(path.join(OUT, 'Vorthanax_RP', 'models', 'blocks', `${NS}_${egg}.geo.json`))
    && [0, 1, 2, 3].every((s) => rpHas(`textures/blocks/${NS}/${egg}${s ? `_crack${s}` : ''}`))
    && fs.existsSync(path.join(OUT, 'Vorthanax_BP', 'loot_tables', NS, 'blocks', `${egg}.json`)),
    `${k}: the ${egg} block has its own model, 4 crack textures, the hatching component and a loot table`);
  check(!!rp.spawn_egg && rp.geometry.default === `geometry.${NS}.pet_${k}` && rpHas(rp.textures.default)
    && lang.includes(`entity.${NS}:pet_${k}.name=`) && lang.includes(`item.spawn_egg.entity.${NS}:pet_${k}.name=`) && lang.includes(`tile.${D.egg}.name=`),
    `${k}: client entity, texture, a creative spawn egg and names for the pup, its spawn egg and its egg`);
}
check(!!ENT[HATCH_DATA.cinderwake.entity].components['minecraft:underwater_movement']
  && ENT[HATCH_DATA.cinderwake.entity].components['minecraft:navigation.generic']?.can_swim === true
  && ENT[HATCH_DATA.cinderwake.entity].components['minecraft:breathable']?.breathes_water === true, 'cinderwake: swims (amphibious, fast underwater) and breathes water');
check(['pyrathrax', 'gorgauth'].every((k) => !!ENT[HATCH_DATA[k].entity].components['minecraft:fire_immune']), 'pyrathrax + gorgauth pups are fire-proof');
const skGlow = json(path.join(OUT, 'Vorthanax_RP', 'render_controllers', `${NS}_pet_skarnox.render_controllers.json`)).render_controllers;
check(!!skGlow[`controller.render.${NS}.pet_skarnox_glow`]?.part_visibility.some((v) => JSON.stringify(v).includes("vorthanax:charge') >= 6")),
  'skarnox: its crystal glow overlay lights crystal by crystal with the charge property');
{ // the Wither Lord pup: a hovering flyer, immune to wither (and to a fall)
  const K = pet.hatchlingKind('witherlord');
  const D = HATCH_DATA.witherlord;
  const W = ENT[D.entity];
  const sens = JSON.stringify(W.components['minecraft:damage_sensor']?.triggers ?? []);
  const ctl = json(path.join(OUT, 'Vorthanax_RP', 'animation_controllers', `${NS}_pet_witherlord.animation_controllers.json`)).animation_controllers;
  const loco = ctl[`controller.animation.${NS}.pet_witherlord.locomotion`]?.states ?? {};
  check(K.ride === 'fly' && K.modes.fly === 3 && D.flyMode === 3 && K.flySpeed > K.walkSpeed && K.immune.includes('wither') && K.tameItem === `${NS}:soul_ember`
    && !!loco.fly && JSON.stringify(loco.idle?.transitions ?? []).includes('fly'),
    `witherlord: a flying ride (mode ${K.modes.fly}, its own fly animation, ${K.flySpeed} b/t), immune to wither, tamed with Soul Embers`);
  check(sens.includes('{"cause":"fall","deals_damage":"no"}') && sens.includes('{"cause":"wither","deals_damage":"no"}'), 'witherlord: its body never takes fall or wither damage');
  const G = W.component_groups;
  check(!W.components['minecraft:physics'] && G[`${NS}:grounded`]?.['minecraft:physics']?.has_gravity === true && G[`${NS}:flight`]?.['minecraft:physics']?.has_gravity === false
    && W.events[`${NS}:mounted`].add?.component_groups.includes(`${NS}:flight`) && W.events[`${NS}:dismounted`].add?.component_groups.includes(`${NS}:grounded`)
    && W.events['minecraft:entity_spawned'].add.component_groups.includes(`${NS}:grounded`),
    'witherlord: it walks with gravity, and drops it while mounted (flight group) - back on climbing off');
}

// ------------------------------------------------------------ 2. the drop: each boss leaves its egg
const src = (f) => fs.readFileSync(bp(f), 'utf8');
const dropBody = (f) => { const s = src(f); const i = s.indexOf('function dropLoot'); return s.slice(i, s.indexOf('\n}\n', i)); };
check(dropBody('titan.js').includes('dropHatchEgg(dim, at, `${NS}:titan_egg`)') && dropBody('cinderwake.js').includes('dropHatchEgg(dim, at, `${NS}:leviathan_egg`)')
  && dropBody('skarnox.js').includes('dropHatchEgg(dim, at, `${NS}:tyrant_egg`)') && dropBody('pyrathrax.js').includes('b.setType(`${NS}:cinder_egg`)')
  && dropBody('witherlord.js').includes('dropHatchEgg(dim, at, `${NS}:soul_egg`)'),
  'Gorgauth, Cinderwake, Skarnox and the Wither Lord drop their eggs on defeat (Pyrathrax keeps placing its Cinder Egg)');
STATS.blocksSet = [];
KEYS.forEach((k, i) => {
  const how = pet.dropHatchEgg(ow, { x: 200 + i * 40, y: 72, z: 200 }, k);
  check(how === 'block' && STATS.blocksSet.some((b) => b === `${HATCH_DATA[k].egg}@minecraft:overworld`), `${k}: on dry ground its egg is placed as a block`);
});
const sailor = addPlayer('Sailor', { x: 905, y: 62, z: 900 }, tide);
STATS.items = [];
const how = pet.dropHatchEgg(tide, { x: 900, y: 70, z: 900 }, HATCH_DATA.cinderwake.egg);
check(how === 'item' && STATS.items.includes(`${HATCH_DATA.cinderwake.egg} x1`) && (sailor._msgs || []).some((m) => plain(m).includes('beside you')),
  'out at sea (no dry ground) the Leviathan Egg drops as an item beside the nearest player');
const howVoid = pet.dropHatchEgg(abyss, { x: 5000, y: 90, z: 5000 }, 'skarnox');
check(howVoid === 'item', 'over a void the egg still drops (as an item)');
sailor.remove();
{ // the Wither Lord himself: the guardian on his throne, then a Hollow Crown re-summon - each kill leaves a Soul Egg
  const W = addPlayer('Wren', { x: 0, y: 64, z: 0 }, ow);
  W._hp = W._max = 1e9;
  const EGG = `${NS}:soul_egg`;
  const lord = () => soul.getEntities({ type: WLM.WL })[0];
  const kj = () => [...kaijus.values()].find((K) => K.D.id === WLM.WL && K.e.isValid);
  const eggs = () => (STATS.blocksSet || []).filter((b) => b === `${EGG}@${SOUL}`).length + (STATS.items || []).filter((i) => i.startsWith(`${EGG} x`)).length;
  const hall = SITES.soulThrone.spot;
  W.teleport({ ...hall }, { dimension: soul });
  await tickN(3000, () => (lord() ? false : undefined));
  check(!!lord(), 'the Wither Lord sits on his throne in the Soulspire Expanse');
  const kill = async () => {
    await tickN(400, () => (kj()?.state === 'fight' ? false : undefined));
    const e = lord();
    const fought = kj()?.state === 'fight';
    STATS.blocksSet = [];
    W._msgs = [];
    e?.applyDamage(WLM.MAX_HP * 2, { cause: 'entityAttack', damagingEntity: W });
    await tickN(270);
    return fought && !lord();
  };
  W.teleport({ x: WLM.CENTER.x, y: 100, z: WLM.CENTER.z - 30 }, { dimension: soul });
  const first = await kill();
  const n1 = eggs();
  check(first && n1 === 1 && (W._msgs || []).some((m) => plain(m).includes('Wither Lord egg')),
    `the guardian falls: his death scene ends with a Soul Egg where the battle ended (${n1}, ${STATS.blocksSet.filter((b) => b.startsWith(EGG)).length ? 'a block' : 'an item'})`);
  W.teleport({ x: WLM.ALTAR.x, y: 100, z: WLM.ALTAR.z - 4 }, { dimension: soul });
  await tickN(45);
  W._slots.Mainhand = new ItemStack(WLM.CROWN, 1);
  STATS.items = [];
  WLM.summonWitherLord(W);
  await tickN(300, () => (lord() ? false : undefined));
  check(!!lord() && !W._slots.Mainhand?.amount, 'a Hollow Crown on the altar calls him back');
  const again = await kill();
  check(again && eggs() === 1, 'he falls again, and that kill leaves a Soul Egg too (every kill drops one)');
  W.remove();
}

// ------------------------------------------------------------ 3. hatching: each egg cracks, hatches and bonds
const p = addPlayer('Ari', { x: 0.5, y: 64, z: 0.5 }, ow);
recordBars(p);
const PUPS = {};
const HATCH_FX = { pyrathrax: 'py_smoke', gorgauth: 'dust_ring', cinderwake: 'cw_steam', skarnox: 'sk_pulse_burst', witherlord: 'wl_flare' };
for (const [i, k] of KEYS.entries()) {
  const K = pet.hatchlingKind(k);
  const loc = { x: 40 + i * 300, y: 64, z: 40 };
  const b = eggBlock(ow, loc, K.egg);
  p.teleport({ x: loc.x + 30, y: 64, z: loc.z }, {});
  eggComp.onTick({ block: b, dimension: ow });
  check(b._crack === 0, `${k}: nobody near - the egg waits`);
  p.teleport({ x: loc.x + 2, y: 64, z: loc.z + 1 }, {});
  STATS.pids = new Set(); STATS.sids = new Set();
  for (let t = 0; t < 3; t++) eggComp.onTick({ block: b, dimension: ow });
  check(b._crack === 3 && STATS.sids.has(`${NS}.egg_crack`) && STATS.sids.has(`${NS}.hatch.${k}.egg`) && STATS.pids.has(K.fx.burst),
    `${k}: with a player near it cracks three times (its own crack sound + ${K.fx.burst.split(':')[1]})`);
  const before = new Set(ow._all().map((e) => e.id));
  eggComp.onTick({ block: b, dimension: ow });
  const pup = ow._all().find((e) => !before.has(e.id) && e.typeId === K.type);
  PUPS[k] = pup;
  check(!!pup && b.typeId === 'minecraft:air', `${k}: it hatches into ${K.type} and the egg is gone`);
  if (!pup) continue;
  const uid = pup.getDynamicProperty('vtxp:uid');
  check(pup._owner === p && pup.hasTag('vtxpet') && records(p)[uid]?.t === k && groups(pup).has('ai') && !groups(pup).has('wild'),
    `${k}: tamed + bonded to the nearest player (record kind "${records(p)[uid]?.t}"), follow AI on`);
  check(STATS.pids.has(`${NS}:${HATCH_FX[k]}`) && STATS.sids.has(`${NS}.egg_hatch`) && STATS.titles.some((t) => plain(t) === plain(K.hatchTitle) && plain(t).includes(`${K.parent.toUpperCase()} HATCHLING`))
    && (p._msgs || []).some((m) => plain(m).includes('hatchling')), `${k}: its own hatch effects (${HATCH_FX[k]}), title and message`);
  await tickN(12);
  check(pup.getProperty(`${NS}:action`) === 1, `${k}: the hatchling roars (action 1)`);
}
check(p._inv && Object.values(p._inv._items).filter((it) => it.typeId === HORN).length === 1, 'the owner got one Bond Horn');

// ------------------------------------------------------------ 4. growth: baby -> juvenile -> adult
for (const k of KEYS) {
  const pup = PUPS[k];
  const G = ENT[pup.typeId].component_groups;
  check(groups(pup).has('baby') && pup._max === G[`${NS}:baby`]['minecraft:health'].max, `${k}: starts as a baby (${pup._max} hp)`);
}
p.teleport({ x: 42, y: 64, z: 41 }, {});
await tickN(45);
check(PUPS.pyrathrax.getProperty(`${NS}:growth`) > 0, `pups grow while loaded (${PUPS.pyrathrax.getProperty(`${NS}:growth`).toFixed(4)})`);
{ // feeding its parent's scales
  const pup = PUPS.pyrathrax;
  const g0 = pup.getProperty(`${NS}:growth`);
  p._slots.Mainhand = new ItemStack(pet.hatchlingKind('pyrathrax').tameItem, 5);
  world.afterEvents.playerInteractWithEntity.fire({ player: p, target: pup, beforeItemStack: p._slots.Mainhand });
  await tickN(2);
  check(pup.getProperty(`${NS}:growth`) > g0 + 0.07 && p._slots.Mainhand.amount === 4, 'feeding an Ember Scale grows the Pyrathrax pup (+8%) and uses one');
}
for (const k of KEYS) {
  const pup = PUPS[k];
  pet.grow(pup, 0.4);
  check(groups(pup).has('juvenile') && !groups(pup).has('baby') && (pup._events || []).includes(`${NS}:to_juvenile`), `${k}: juvenile at 35%+`);
  STATS.titles.length = 0;
  pet.grow(pup, 1);
  check(groups(pup).has('adult') && !!pup.getComponent('minecraft:rideable') && pup._max === ENT[pup.typeId].component_groups[`${NS}:adult`]['minecraft:health'].max
    && STATS.titles.some((t) => plain(t).includes('FULLY GROWN')), `${k}: adult at 100% - rideable, ${pup._max} hp, "FULLY GROWN"`);
}

// ------------------------------------------------------------ 5. the Bond Horn menu: status, stay, follow, call
for (const k of KEYS) {
  const pup = PUPS[k];
  const K = pet.hatchlingKind(k);
  const uid = pup.getDynamicProperty('vtxp:uid');
  p.setDynamicProperty('vtxp:active', uid);
  p.teleport({ x: pup.location.x + 3, y: 64, z: pup.location.z }, {});
  let forms = await menu(p, 'Stay here');
  const m = forms[0];
  check(!!m && m.title.startsWith('vtxui') && plain(m.title).includes(`${K.noun} Bond`) && /Growth/.test(m.body) && /Health/.test(m.body)
    && plain(m.body).includes(K.ability.name) && m.buttons.some((b) => plain(b).includes(`Call your ${K.noun}`)) && m.buttons.some((b) => plain(b).startsWith('Ride'))
    && m.icons.every((i) => i.startsWith(`textures/ui/${NS}/icon_`) && rpHas(i)), `${k}: "${plain(m?.title)}" menu - status, ability, Call / Ride / Stay, styled icons`);
  check(pup.getDynamicProperty('vtxp:stay') === true && !groups(pup).has('ai') && p._bars.some((b) => b.includes('settles down')), `${k}: "Stay here" - it waits (follow AI off)`);
  forms = await menu(p, 'Follow me');
  check(pup.getDynamicProperty('vtxp:stay') === false && groups(pup).has('ai'), `${k}: "Follow me" - follow AI back on`);
  p.teleport({ x: pup.location.x + 40, y: 64, z: pup.location.z + 10 }, {});
  forms = await menu(p, `Call your ${K.noun}`);
  check(hdist(pup.location, p.location) < 5, `${k}: "Call your ${K.noun}" brings it to the player`);
}
{ // switching between companions
  const forms = await menu(p, 'Switch Companion', 'Gorgauth Pup');
  check(forms.some((f) => plain(f.title).includes('Your Companions') && f.buttons.length === KEYS.length)
    && p.getDynamicProperty('vtxp:active') === PUPS.gorgauth.getDynamicProperty('vtxp:uid'), 'the Bond Horn can switch between your companions');
}

// ------------------------------------------------------------ 6. abilities: they hit foes and spare friends
const bo = addPlayer('Bo', { x: 0, y: 64, z: 0 }, ow);
const SITE = (i) => ({ x: 2000 + i * 400, y: 64, z: 2000 });
const ABIL_FX = { pyrathrax: 'py_trail', gorgauth: 'dust_ring', cinderwake: 'cw_lance_core', skarnox: 'sk_beam_core', witherlord: 'hatch_soul_skull' };
const ABIL_SND = { pyrathrax: 'spit', gorgauth: 'pound', cinderwake: 'jet', skarnox: 'spit', witherlord: 'skulls' };
const withered = (e) => (e._effects?.wither ?? 0) > 0;
for (const [i, k] of KEYS.entries()) {
  const pup = PUPS[k];
  const s = SITE(i);
  pup.teleport({ ...s }, {}); pup.setRotation({ x: 0, y: 0 });
  p.teleport({ x: s.x - 2, y: 64, z: s.z - 1 }, {});
  bo.teleport({ x: s.x + 2, y: 64, z: s.z + 4 }, {});
  const far = k === 'gorgauth' ? 3 : 5;
  const zombie = mob(ow, 'minecraft:zombie', { x: s.x, y: 64, z: s.z + far }, ['monster', 'zombie', 'mob']);
  const villager = mob(ow, 'minecraft:villager_v2', { x: s.x + 1.2, y: 64, z: s.z + far }, ['villager', 'mob']);
  const folk = mob(ow, 'minecraft:villager_v2', { x: s.x - 1.2, y: 64, z: s.z + far + 0.5 }, ['mob']); folk.addTag('vtx_npc:test');
  const wild = ow.spawnEntity('vorthanax:pet_gorgauth', { x: s.x + 0.8, y: 64, z: s.z + far - 0.6 });   // another (wild) pet
  groups(wild);
  const wolf = mob(ow, 'minecraft:wolf', { x: s.x - 0.8, y: 64, z: s.z + far - 0.6 }, ['wolf', 'mob']); wolf._tame = { isTamed: true };
  const friends = [p, bo, villager, folk, wild, wolf];
  const hp0 = friends.map((f) => f._hp);
  STATS.pids = new Set(); STATS.sids = new Set();
  const charges = [];
  let acted = false, zWither = false, fWither = false;
  await tickN(90, () => {
    charges.push(pup.getProperty(`${NS}:charge`) ?? 0);
    if (pup.getProperty(`${NS}:action`) === 2) acted = true;
    if (withered(zombie)) zWither = true;
    if (friends.some(withered)) fWither = true;
  });
  const hits = dmgTo('minecraft:zombie', pup);
  check(acted && hits.length > 0 && STATS.pids.has(`${NS}:${ABIL_FX[k]}`) && STATS.sids.has(`${NS}.hatch.${k}.${ABIL_SND[k]}`),
    `${k}: ${pet.hatchlingKind(k).ability.name} fires on its own at a zombie (${hits.length} hits, ${hits.reduce((a, d) => a + d[1], 0).toFixed(1)} dmg, ${ABIL_FX[k]})`);
  check(friends.every((f, j) => f._hp === hp0[j]) && dmgBy(pup).every((d) => d[0] === 'minecraft:zombie'),
    `${k}: owner, another player, a villager, realm folk, another pet and a tamed wolf right next to it are untouched`);
  if (k === 'witherlord') {
    check(zWither && !fWither, 'witherlord: the soul skulls home in and wither the zombie - never a friend');
  }
  if (k === 'skarnox') {
    const rise = charges.filter((c, j) => j && c > charges[j - 1]).length;
    check(Math.max(...charges) === 7 && rise >= 6 && charges[charges.length - 1] === 0,
      `skarnox: the crystals light up one by one while it charges (charge 0..${Math.max(...charges)} in ${rise} steps), then go dark`);
  }
  for (const e of [zombie, villager, folk, wild, wolf]) if (e.isValid) e.remove();
}
{ // a baby's ability is weaker than an adult's
  const baby = ow.spawnEntity(HATCH_DATA.gorgauth.entity, { x: 4000, y: 64, z: 4000 });
  const z1 = mob(ow, 'minecraft:zombie', { x: 4000, y: 64, z: 4002.5 }, ['monster', 'mob']);
  pet.useAbility(baby, z1);
  await tickN(40);
  const babyDmg = dmgTo('minecraft:zombie', baby).reduce((a, d) => a + d[1], 0);
  const adultDmg = Math.max(...dmgTo('minecraft:zombie', PUPS.gorgauth).map((d) => d[1]));
  check(babyDmg > 0 && babyDmg < adultDmg, `a baby pounds too, but softer (${babyDmg.toFixed(1)} < ${adultDmg.toFixed(1)})`);
  baby.remove(); if (z1.isValid) z1.remove();
}
{ // cooldown: no second ability right away
  const pup = PUPS.pyrathrax;
  const z2 = mob(ow, 'minecraft:zombie', { x: pup.location.x, y: 64, z: pup.location.z + 4 }, ['monster', 'mob']);
  const first = pet.useAbility(pup, z2);
  check(first === true && pet.useAbility(pup, z2) === false, 'abilities respect their cooldown');
  z2.remove();
  await tickN(pet.hatchlingKind('pyrathrax').ability.cooldown + 5);
}

// ------------------------------------------------------------ 7. the guard: a pet's damage never lands on a friend
{
  const pup = PUPS.gorgauth;
  const villager = mob(ow, 'minecraft:villager_v2', { x: 0, y: 64, z: 5 }, ['villager', 'mob']);
  const folk = mob(ow, 'minecraft:villager_v2', { x: 0, y: 64, z: 6 }, ['mob']); folk.addTag('vtx_resident');
  const golem = mob(ow, 'minecraft:iron_golem', { x: 0, y: 64, z: 7 }, ['irongolem', 'mob']);
  const cat = mob(ow, 'minecraft:cat', { x: 0, y: 64, z: 8 }, ['cat', 'mob']); cat._tame = { isTamed: true };
  const zombie = mob(ow, 'minecraft:zombie', { x: 0, y: 64, z: 9 }, ['monster', 'mob']);
  const hydra = ow.spawnEntity('vorthanax:pet_hydra', { x: 0, y: 64, z: 10 });
  check([p, bo, villager, folk, golem, cat, hydra, PUPS.skarnox].every((f) => fireGuard(pup, f) === true),
    'the guard cancels any pet damage to its owner, players, villagers, realm folk, golems, tamed animals and other pets');
  check(fireGuard(pup, zombie) === false && fireGuard(zombie, p) === false, 'it never blocks a pet hurting a monster, or anything else');
  let burned = false; villager.setOnFire = () => { burned = true; return true; };
  world.afterEvents.entityHitEntity.fire({ damagingEntity: PUPS.pyrathrax, hitEntity: villager });
  let zburn = false; zombie.setOnFire = () => { zburn = true; return true; };
  world.afterEvents.entityHitEntity.fire({ damagingEntity: PUPS.pyrathrax, hitEntity: zombie });
  check(!burned && zburn && PUPS.pyrathrax.getProperty(`${NS}:action`) === 3, 'the Pyrathrax pup\'s bite burns foes, never friends (and plays its bite)');
  for (const e of [villager, folk, golem, cat, zombie, hydra]) if (e.isValid) e.remove();
}

// ------------------------------------------------------------ 8. riding: the adults walk (and the Cinderwake pup swims)
p.getBlockFromViewDirection = () => undefined;     // open air ahead
const rideSpeed = {};
for (const [i, k] of KEYS.entries()) {
  if (k === 'witherlord') continue;                  // (it flies: below)
  const pup = PUPS[k];
  const K = pet.hatchlingKind(k);
  const s = { x: 6000 + i * 400, y: 64, z: 6000 };
  pup.teleport({ ...s }, {});
  p.teleport({ x: s.x + 1, y: 64, z: s.z }, {});
  p.setRotation({ x: 0, y: 0 }); p._view = { x: 0, y: 0, z: 1 };
  p.setDynamicProperty('vtxp:active', pup.getDynamicProperty('vtxp:uid'));
  await menu(p, 'Ride');
  await tickN(3);
  check(pup._riders?.[0] === p && !groups(pup).has('ai') && (pup._events || []).includes(`${NS}:mounted`), `${k}: "Ride" seats the owner (AI off while ridden)`);
  p._move = { x: 0, y: 1 };
  const z0 = pup.location.z;
  await tickN(20);
  rideSpeed[k] = (pup.location.z - z0) / 20;
  check(pup.location.z - z0 > 3 && pup.getProperty(`${NS}:mode`) === 1, `${k}: walks where the rider looks (${(pup.location.z - z0).toFixed(1)} blocks in 1 s, walk anim)`);
  p._move = { x: 0, y: 0 }; p._buttons.Jump = true;
  const y0 = pup.location.y;
  await tickN(3);
  check(pup.location.y > y0 + 0.5, `${k}: jump = leap (${(pup.location.y - y0).toFixed(2)} up)`);
  p._buttons.Jump = false;
  await tickN(12);
  const zombie = mob(ow, 'minecraft:zombie', { x: pup.location.x, y: 64, z: pup.location.z + (k === 'gorgauth' ? 2.5 : 6) }, ['monster', 'mob']);
  const n0 = dmgTo('minecraft:zombie', pup).length;
  STATS.pids = new Set();
  use(p, HORN);
  await tickN(45);
  check(dmgTo('minecraft:zombie', pup).length > n0 && STATS.pids.has(`${NS}:${ABIL_FX[k]}`), `${k}: the Bond Horn while riding uses its ${K.ability.name}`);
  p._bars.length = 0;
  use(p, HORN);
  await tickN(2);
  check(p._bars.some((b) => b.includes('recharging')), `${k}: ...then it has to recharge`);
  if (zombie.isValid) zombie.remove();
  pup._riders = [];                                  // sneak: climb off
  await tickN(3);
  check(groups(pup).has('ai') && (pup._events || []).includes(`${NS}:dismounted`) && pup.getProperty(`${NS}:mode`) === 0, `${k}: climbing off gives it its AI back`);
  await tickN(Math.max(0, K.ability.cooldown - 50));
}
{ // the Cinderwake adult in water: swims fast, jet from the saddle
  const pup = PUPS.cinderwake;
  p.setDynamicProperty('vtxp:active', pup.getDynamicProperty('vtxp:uid'));
  p.teleport({ x: 8000, y: 52, z: 8000 }, { dimension: tide });
  await tickN(6);                                    // the sea around the player loads (reefs + structures)
  let s;                                             // open water: nothing solid in a 3 x 16 x 40 lane
  for (let k = 0; k < 64 && !s; k++) {
    const c = { x: 7900 + (k % 8) * 25, y: 52, z: 7900 + Math.floor(k / 8) * 25 };
    let open = true;
    for (let dz = -4; dz <= 36 && open; dz += 2) for (const dx of [-1, 0, 1]) for (const y of [44, 48, 52, 56, 60]) {
      if (tide._solid({ x: c.x + dx, y, z: c.z + dz }) !== 'minecraft:water') open = false;
    }
    if (open) s = c;
  }
  check(!!s, 'found open water for the swim test');
  pup.teleport({ ...s }, { dimension: tide });
  p.teleport({ x: s.x + 1, y: 52, z: s.z }, { dimension: tide });
  p.setRotation({ x: 0, y: 0 }); p._view = { x: 0, y: -0.2, z: 0.98 };
  await tickN(4);
  check(pup.getProperty(`${NS}:mode`) === 2, 'cinderwake: in water (not ridden) it swims (swim anim)');
  await menu(p, 'Ride');
  await tickN(3);
  p._move = { x: 0, y: 1 };
  const a = { ...pup.location };
  await tickN(20);
  const sw = hdist(pup.location, a) / 20;
  check(pup._riders?.[0] === p && pup.getProperty(`${NS}:mode`) === 2 && sw > 2 * rideSpeed.cinderwake && pup.location.y < a.y,
    `cinderwake: ridden in water it swims fast where you look (${sw.toFixed(2)} b/t vs ${rideSpeed.cinderwake.toFixed(2)} on land, diving)`);
  p._move = { x: 0, y: 0 };
  const guardian = mob(tide, 'minecraft:guardian', { x: pup.location.x, y: pup.location.y, z: pup.location.z + 7 }, ['monster', 'guardian', 'mob']);
  STATS.pids = new Set();
  await tickN(Math.max(0, pet.hatchlingKind('cinderwake').ability.cooldown - 40));
  p._view = { x: 0, y: 0, z: 1 };
  use(p, HORN);
  await tickN(40);
  check(dmgTo('minecraft:guardian', pup).length > 1 && STATS.pids.has(`${NS}:cw_lance_core`) && STATS.pids.has(`${NS}:cw_lance_halo`),
    'cinderwake: the Bond Horn fires its water jet underwater too (a guardian is hit again and again)');
  if (guardian.isValid) guardian.remove();
  pup._riders = [];
  await tickN(3);
  p._view = { x: 0, y: 0, z: 1 };
  pup.teleport({ x: 50, y: 64, z: 50 }, { dimension: ow });
  p.teleport({ x: 52, y: 64, z: 50 }, { dimension: ow });
}
{ // the Wither Lord adult flies: it hovers like its parent, rises, sinks, steers - and never touches down
  const pup = PUPS.witherlord;
  const K = pet.hatchlingKind('witherlord');
  const s = { x: 9000, y: 64, z: 9000 };
  pup.teleport({ ...s }, { dimension: ow });
  p.teleport({ x: s.x + 1, y: 64, z: s.z }, { dimension: ow });
  p.setRotation({ x: 0, y: 0 }); p._view = { x: 0, y: 0, z: 1 };
  p.setDynamicProperty('vtxp:active', pup.getDynamicProperty('vtxp:uid'));
  await menu(p, 'Ride');
  await tickN(12);
  const up = () => pup.location.y - 64;
  let low = up();
  const track = () => { if (pup._riders?.length) low = Math.min(low, up()); };
  check(pup._riders?.[0] === p && !groups(pup).has('ai') && groups(pup).has('flight') && pup.getProperty(`${NS}:mode`) === K.modes.fly && up() > 0.3,
    `witherlord: "Ride" seats the owner; it lifts into its hover (${up().toFixed(2)} up, gravity off, fly anim)`);
  p._move = { x: 0, y: 1 };
  let a = { ...pup.location };
  await tickN(20, track);
  check(pup.location.z - a.z > 6 && Math.abs(pup.location.y - a.y) < 0.8,
    `witherlord: flies where the rider looks (${(pup.location.z - a.z).toFixed(1)} blocks in 1 s, level)`);
  p._move = { x: 0, y: 0 }; p._buttons.Jump = true;
  a = { ...pup.location };
  await tickN(20, track);
  p._buttons.Jump = false;
  check(up() > a.y - 64 + 3, `witherlord: jump rises (${(pup.location.y - a.y).toFixed(1)} up in 1 s)`);
  await tickN(15, track);                            // the climb eases off
  a = { ...pup.location };
  await tickN(40, track);
  check(dist(pup.location, a) < 1 && pup.getProperty(`${NS}:mode`) === K.modes.fly && up() > 4,
    `witherlord: let go and it hovers in place, ${up().toFixed(1)} up (drifted ${dist(pup.location, a).toFixed(2)} in 2 s)`);
  p.setRotation({ x: 0, y: 90 }); p._view = { x: -1, y: 0, z: 0 };
  p._move = { x: 0, y: 1 };
  a = { ...pup.location };
  await tickN(30, track);
  const yaw = ((pup.getRotation().y % 360) + 360) % 360;
  check(Math.abs(yaw - 90) < 2 && a.x - pup.location.x > 5, `witherlord: it steers - turns to the rider's heading (yaw ${yaw.toFixed(0)}) and flies that way (${(a.x - pup.location.x).toFixed(1)} blocks)`);
  p._move = { x: 0, y: 0 }; p._view = { x: 0, y: -0.9, z: 0.44 };
  a = { ...pup.location };
  await tickN(60, track);
  check(a.y - pup.location.y > 3 && up() >= 0.3 && up() < 0.7, `witherlord: looking down sinks it (${(a.y - pup.location.y).toFixed(1)} down) to a hover just off the ground (${up().toFixed(2)})`);
  check(low >= 0.3, `witherlord: it never touched down while ridden (lowest ${low.toFixed(2)} above the ground)`);
  // the horn from the saddle: Soul Skulls at what the rider looks at
  p._view = { x: -1, y: 0, z: 0 };
  const zombie = mob(ow, 'minecraft:zombie', { x: pup.location.x - 7, y: pup.location.y, z: pup.location.z }, ['monster', 'mob']);
  const n0 = dmgTo('minecraft:zombie', pup).length;
  STATS.pids = new Set();
  let zw = false;
  use(p, HORN);
  await tickN(50, () => { track(); if (withered(zombie)) zw = true; });
  check(dmgTo('minecraft:zombie', pup).length > n0 && zw && STATS.pids.has(`${NS}:hatch_soul_skull`) && !withered(p),
    'witherlord: the Bond Horn while riding looses its Soul Skulls (the zombie is hit and withered, the rider is not)');
  if (zombie.isValid) zombie.remove();
  // immune to wither, and so is its rider
  p.addEffect('wither', 200); pup.addEffect('wither', 200);
  await tickN(3, track);
  const hurt = (e, cause) => { const ev = { hurtEntity: e, damage: 2, damageSource: { cause }, cancel: false }; world.beforeEvents.entityHurt.fire(ev, e.typeId); return ev.cancel; };
  check(!withered(p) && !withered(pup), 'witherlord: wither never stays on the pup or its rider');
  check(hurt(p, 'wither') && hurt(pup, 'wither') && !hurt(bo, 'wither') && !hurt(p, 'fall') && !hurt(p, 'entityAttack'),
    'witherlord: wither damage is cancelled for the pup and its rider (not for anyone else, and nothing but wither)');
  // climbing off high up: slow falling, no fall damage
  p._buttons.Jump = true;
  await tickN(25, track);
  p._buttons.Jump = false;
  await tickN(10, track);
  const hi = up();
  pup._riders = [];                                  // sneak: climb off
  await tickN(2);
  const sf = (p._effects?.slow_falling ?? 0) > 0;
  const fd0 = STATS.fallDamage || 0, hp0 = p._hp;
  p._physics = true;
  await tickN(400, () => (p.location.y <= 64.001 ? false : undefined));
  p._physics = false;
  check(hi > 5 && sf && p.location.y <= 64.001 && (STATS.fallDamage || 0) === fd0 && p._hp === hp0,
    `witherlord: climbing off ${hi.toFixed(1)} blocks up gives slow falling - the rider floats down, no fall damage`);
  check(groups(pup).has('ai') && groups(pup).has('grounded') && !groups(pup).has('flight') && pup.getProperty(`${NS}:mode`) !== K.modes.fly,
    'witherlord: unridden it gets its gravity and its AI back');
  { // the control: the same drop with nothing to slow it does hurt (the mock's fall damage is real)
    const fen = addPlayer('Fen', { x: s.x + 50, y: 64 + hi, z: s.z }, ow);
    fen._physics = true;
    await tickN(200, () => (fen.location.y <= 64.001 ? false : undefined));
    check((STATS.fallDamage || 0) > fd0, `(control: the same fall without slow falling deals ${(STATS.fallDamage || 0) - fd0} damage)`);
    fen.remove();
  }
  pup.teleport({ x: 52, y: 64, z: 52 }, { dimension: ow });
  p.teleport({ x: 52, y: 64, z: 50 }, { dimension: ow });
  p._view = { x: 0, y: 0, z: 1 }; p.setRotation({ x: 0, y: 0 });
}
{ // babies cannot carry anyone
  const baby = ow.spawnEntity(HATCH_DATA.skarnox.entity, { x: 60, y: 64, z: 60 });
  baby.getComponent('minecraft:tameable').tame(p);
  baby.triggerEvent(`${NS}:on_tame`);
  await tickN(22);   // the slow loop bonds it
  const uid = baby.getDynamicProperty('vtxp:uid');
  p.setDynamicProperty('vtxp:active', uid);
  p.teleport({ x: 61, y: 64, z: 60 }, {});
  const forms = await menu(p);
  check(!!uid && records(p)[uid]?.t === 'skarnox' && !forms[0]?.buttons.some((b) => plain(b).startsWith('Ride')) && !baby.getComponent('minecraft:rideable'),
    'a spawn-egg hatchling tamed with its scales is bonded too; babies show no "Ride" and cannot be mounted');
  baby.remove();
}

// ------------------------------------------------------------ 9. old ember hydras from older worlds still work
{
  const cy = addPlayer('Cy', { x: -300, y: 64, z: -300 }, ow);
  recordBars(cy);
  cy.setDynamicProperty('vtxp:pets', JSON.stringify({ old1: { g: 0, v: 1, gr: 1, n: '', hp: 150, mx: 200, st: false, d: 'minecraft:overworld', x: -300, y: 64, z: -300 } }));
  cy.setDynamicProperty('vtxp:active', 'old1');
  const forms = await menu(cy, 'Call your Hydra');
  const m = forms[0];
  const ember = ow.getEntities({ type: 'vorthanax:pet_hydra', tags: ['vtxp:old1'] })[0];
  check(!!m && plain(m.title).includes('Hydra Bond') && plain(m.body).includes('Cinder Hydra') && plain(m.body).includes('(Ember)'),
    'an old ember-hydra record (no kind) still opens the Hydra Bond menu as a Cinder Hydra');
  check(!!ember && ember.getProperty(`${NS}:variant`) === 1 && (ember._events || []).includes(`${NS}:set_ember`) && ember._owner === cy
    && records(cy).old1?.t === 'vorthanax', 'calling it re-summons an ember pet_hydra (variant 1, set_ember), bonded, record upgraded');
  let burned = false;
  const z = mob(ow, 'minecraft:zombie', { x: -300, y: 64, z: -296 }, ['monster', 'mob']); z.setOnFire = () => { burned = true; return true; };
  world.afterEvents.entityHitEntity.fire({ damagingEntity: ember, hitEntity: z });
  check(burned && ember.getProperty(`${NS}:action`) === 6, 'its bite still burns (ember) and plays the hydra bite');
  z.remove();
  const before = new Set(ow._all().map((e) => e.id));
  const b = eggBlock(ow, { x: -290, y: 64, z: -300 }, `${NS}:cinder_egg`);
  cy.teleport({ x: -291, y: 64, z: -300 }, {});
  for (let t = 0; t < 4; t++) eggComp.onTick({ block: b, dimension: ow });
  const hatched = ow._all().filter((e) => !before.has(e.id) && pet.isPetType(e.typeId));
  check(hatched.length === 1 && hatched[0].typeId === HATCH_DATA.pyrathrax.entity, 'a new Cinder Egg hatches the Pyrathrax pup (not an ember hydra)');
}

// ------------------------------------------------------------ 10. codex, despawn + arena guard
{
  const ch = codex.codexChapters().find((c) => c.id === 'pets');
  const pages = ch?.pages ?? [];
  check(ch?.title === 'Hatchlings' && KEYS.every((k) => pages.some((pg) => pg.id === `pets:${k}` && rpHas(pg.icon) && codex.pageText(pg, p).length > 200)),
    `the codex "Hatchlings" chapter has a page (and egg icon) for every boss hatchling (${pages.map((pg) => pg.title).join(' / ')})`);
  const hp = pages.find((pg) => pg.id === 'pets:hatch');
  check(['Titan Egg', 'Leviathan Egg', 'Tyrant Egg', 'Cinder Egg', 'Hydra Egg'].every((n) => plain(codex.pageText(hp, p)).includes(n)), 'the Hatching page names every egg');
  const arena = guard.arenas()[0];
  check(KEYS.every((k) => guard.belongs(PUPS[k], arena)), 'the arena guard never removes a hatchling');
}

// ------------------------------------------------------------ 11. the registry: a new boss adds its hatchling with one call
{
  let used = 0;
  const T = pet.registerHatchling({
    key: 'testling', type: `${NS}:pet_testling`, egg: `${NS}:testling_egg`, name: 'Testling', noun: 'Testling',
    tameItem: 'minecraft:bone', scale: [0.5, 1], ride: 'walk',
    ability: { name: 'Test Zap', cooldown: 40, range: 10, use(pp, ctx) { used++; return !!ctx.target && ctx.power > 0; } },
  });
  check(T.stages[2] === 'Adult Testling' && T.fx.burst && T.sounds.chirp && pet.isPetType(`${NS}:pet_testling`), 'registerHatchling fills in the defaults (stages, effects, sounds)');
  const dd = addPlayer('Dee', { x: -900, y: 64, z: -900 }, ow);
  const before = new Set(ow._all().map((e) => e.id));
  const b = eggBlock(ow, { x: -899, y: 64, z: -900 }, `${NS}:testling_egg`);
  for (let t = 0; t < 4; t++) eggComp.onTick({ block: b, dimension: ow });
  const tl = ow._all().find((e) => !before.has(e.id) && e.typeId === `${NS}:pet_testling`);
  const uid = tl?.getDynamicProperty('vtxp:uid');
  check(!!tl && tl._owner === dd && records(dd)[uid]?.t === 'testling', 'its egg hatches it, bonded to the player');
  const forms = await menu(dd);
  check(plain(forms[0]?.title).includes('Testling Bond'), 'the Bond Horn menu works for it');
  await tickN(70);                                   // (its hatch roar plays out first)
  const z = mob(ow, 'minecraft:zombie', { x: tl.location.x, y: 64, z: tl.location.z + 4 }, ['monster', 'mob']);
  let acted = false;
  await tickN(25, () => { if (tl.getProperty(`${NS}:action`) === 2) acted = true; });
  check(used > 0 && acted, 'it defends with its ability on its own');
  pet.registerHatchling({ ...T, name: 'Testling II', noun: 'Testling' });
  check(pet.hatchlingKind('testling').name === 'Testling II' && pet.hatchlingKinds().filter((K) => K.key === 'testling').length === 1, 'registering a key again replaces it');
  z.remove();
  tl.applyDamage(9999, { cause: 'entityAttack' });
  await tickN(2);
  check((dd._msgs || []).some((m) => plain(m).includes('retreats into the rift')) && typeof world.getDynamicProperty(`vtxp:dead:${uid}`) === 'number',
    'a fallen companion retreats into the rift (and can be called back later)');
}

report();
