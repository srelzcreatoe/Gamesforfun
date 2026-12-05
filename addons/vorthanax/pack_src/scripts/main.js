// VORTHANAX, THE ENDER HYDRA (+ PYRATHRAX, THE CINDER HYDRA) - boss AI, attacks and cinematics.
// Stable Script API only (@minecraft/server 2.11.0) - no experimental toggles needed.
import {
  world,
  system,
  ItemStack,
  EntityDamageCause,
  GameMode,
  EasingType,
  InputPermissionCategory,
  HudVisibility,
  Difficulty,
} from "@minecraft/server";
import { PART_SETS, POSE_SETS, MOUTHS } from "./pose_data.js";
import {
  NS, RIFT, ABYSS, PART, DIMS, V, add, sub, mul, len, hlen, norm, dist, hdist, lerpV, clamp, rand, randInt, wrapDeg,
  yawTo, dirFromYaw, localToWorld, rotY, safe, valid, particle, sound, segment, beam, zigzag, groundBelow, rayDist,
  griefing, difficultyMult, isTargetablePlayer, isKaiju, victims, centerOf, shake, wearingFullSet, consumeHeld,
  titleAll, OURS, SKIP_TYPES, SITES, registerBosses, setActing, rivalTargets, rivalHurt, isOurBoss, rivalryOn,
} from "./lib.js";
import { bossBars } from "./bossbar.js";
import { realmOf, arenaCenter } from "./realm.js";
import "./gear.js";       // Hydra Armor v2 (wing gliding, night glow) + the six weapons
import "./pet.js";        // hatchable pet hydra: growth, riding, lasers, Rift Waypoints
import { titanNear } from "./titan.js";   // Gorgauth, the Cinder Colossus (Ember Abyss titan)
import "./cinderwake.js";  // Cinderwake, the Reef Leviathan (Tidewake Sea kaiju)
import "./skarnox.js";     // Skarnox, the Glowscar Tyrant (Glowscar Wastes kaiju)
import { summonPyrathrax } from "./pyrathrax.js";   // Pyrathrax, the Caldera Hydra (Ember Abyss kaiju)
import "./npc.js";         // the realm folk: Harbor Master Maren and Warden Kessa Vane
import "./clash.js";       // Kaiju Rivalry: the Clash Horn sets the bosses against each other
import "./portals.js";     // permanent key portals: registerRealmPortal()
import "./codex.js";       // the Vorthanax Codex guide book: registerCodexPage()
import "./kit.js";         // creative test kit: /vorthanax:kit, /function vorthanax/kit
import "./waypoints.js";   // boss heads on the locator bar: registerBossWaypoint()
import "./realm_time.js";  // each realm holds its own hour while everyone is inside
import "./arena_guard.js"; // boss arenas stay clear of other mobs
import "./realm_spawns.js"; // realm mob spawner: registerRealmMob(), registerSafeZone()

// ---------------------------------------------------------------- constants
const HYDRA = `${NS}:ender_hydra`;
const EMBER = `${NS}:ember_hydra`;
const CRYSTAL = `${NS}:void_crystal`;
const CORPSE = `${NS}:corpse`;
const EGG = `${NS}:abyssal_egg`;
const SCALE_ITEM = `${NS}:hydra_scale`;
const P_MODE = `${NS}:mode`;
const P_ACT = `${NS}:action`;
const P_PHASE = `${NS}:phase`;
const MODE = { FLY: 0, HOVER: 1, GROUND: 2, WALK: 3, DIVE: 4, GLIDE: 5 };
const ACT = {
  NONE: 0, ROAR: 1, BREATH_L: 2, BREATH_C: 3, BREATH_R: 4, BEAM: 5, BITE: 6, TAIL: 7, STOMP: 8, SPIT: 9, PHASE_ROAR: 10,
  RIFT_LIGHTNING: 11, SKY_CALL: 12,
};
/** both hydras share one skeleton, animation set and AI; this is what makes each one itself */
export const BOSSES = {
  [HYDRA]: {
    key: "vorthanax", variant: 0, maxHp: 1500, bodyY: 8.2, partScale: 1,
    name: "§5§lVorthanax§r§d, the Ender Hydra", short: "Vorthanax", barName: "§d§lVorthanax", epithet: "§5The Ender Hydra",
    title: "§5§lVORTHANAX", subtitle: "§dThe Ender Hydra §7- §cKaiju of the Void",
    stage2: ["§5§lSTAGE II", "§dThe Rift Tears Open"], stage3: ["§4§lSTAGE III", "§cApocalypse of the Three Maws"],
    fallen: ["§5§lVORTHANAX HAS FALLEN", "§dThe three maws are silent... for now."],
    xp: 60000,
    fx: { flame: "void_flame", spark: "void_spark", burst: "void_burst", burstS: "void_burst_small", orb: "orb_core",
      meteor: "meteor_core", trail: "void_trail", beam: "beam_void", beamCore: "beam_core", bolt: "lightning_void",
      charge: "beam_charge", ring: "warning_ring", phase: "phase_burst", flash: "bite_flash" },
    sideFlame: { l: "void", c: "void", r: "hell" },
    crystals: true,
  },
  [EMBER]: {
    key: "pyrathrax", variant: 1, maxHp: 2400, bodyY: 9.8, partScale: 1.2,
    name: "§c§lPyrathrax§r§6, the Cinder Hydra", short: "Pyrathrax", barName: "§6§lPyrathrax", epithet: "§cThe Cinder Hydra",
    title: "§c§lPYRATHRAX", subtitle: "§6The Cinder Hydra §7- §4Wrath of the Ember Abyss",
    stage2: ["§c§lSTAGE II", "§6The Abyss Erupts"], stage3: ["§4§lSTAGE III", "§cA Sky of Falling Fire"],
    fallen: ["§c§lPYRATHRAX HAS FALLEN", "§6The caldera finally cools..."],
    xp: 90000,
    fx: { flame: "hell_flame", spark: "hell_ember", burst: "ember_burst", burstS: "hell_burst", orb: "magma_core",
      meteor: "magma_meteor", trail: "ember_trail", beam: "beam_ember", beamCore: "beam_ember_core", bolt: "lightning_ember",
      charge: "ember_charge", ring: "warning_ring_ember", phase: "ember_phase_burst", flash: "ember_flash" },
    sideFlame: { l: "hell", c: "hell", r: "hell" },
    crystals: false,
  },
};
export const HYDRA_TYPES = Object.keys(BOSSES).filter((t) => t !== EMBER);   // the old Cinder Hydra is retired (pyrathrax.js)
const isHydra = (e) => !!e && HYDRA_TYPES.includes(e.typeId);

// ---------------------------------------------------------------- damage
function hurt(h, target, amount, cause = EntityDamageCause.entityAttack, fireSecs = 0) {
  if (!valid(target)) return;
  if (target.typeId !== "minecraft:player" && isOurBoss(target)) {   // Kaiju Rivalry: another of our bosses
    if (!h || target.id !== h.e?.id) rivalHurt(target, amount * (h && h.phase ? phaseMult(h) : 1), h && valid(h.e) ? h.e : undefined);
    return;
  }
  let dmg = amount * difficultyMult() * (h && h.phase ? phaseMult(h) : 1) * (h && h.def ? h.def.partScale : 1);
  const player = target.typeId === "minecraft:player";
  if (!player) dmg *= isKaiju(target) ? 3.0 : 1.5;
  if (player && wearingFullSet(target)) dmg *= 0.85;
  safe(() => target.applyDamage(dmg, h && valid(h.e) ? { cause, damagingEntity: h.e } : { cause }));
  if (fireSecs > 0) safe(() => target.setOnFire(fireSecs, true));
}
function knock(target, from, h = 1.2, v = 0.5) {
  const d = norm(V(target.location.x - from.x, 0, target.location.z - from.z));
  if (target.typeId === "minecraft:player") {
    safe(() => target.applyKnockback({ x: d.x * h, z: d.z * h }, v));
  } else {
    safe(() => target.applyImpulse(V(d.x * h * 0.6, v * 0.6, d.z * h * 0.6)));
  }
}
function phaseMult(h) {
  return h.phase >= 3 ? 1.3 : h.phase === 2 ? 1.15 : 1.0;
}
function explode(h, dim, loc, radius, extraDmg = 0) {
  const breaks = griefing() && (h && h.dim ? !realmOf(h.dim) : true);
  safe(() => dim.createExplosion(loc, radius, { breaksBlocks: breaks, causesFire: false, source: h && valid(h.e) ? h.e : undefined }));
  particle(dim, fxId(h, "burst"), loc);
  particle(dim, "minecraft:huge_explosion_emitter", loc);
  if (extraDmg > 0) for (const v of victims(dim, loc, radius + 1.5)) hurt(h, v, extraDmg, EntityDamageCause.magic);
}
/** particle id from the boss palette (falls back to the void set) */
function fxId(h, k) {
  const fx = h && h.def ? h.def.fx : BOSSES[HYDRA].fx;
  return `${NS}:${fx[k]}`;
}

// ---------------------------------------------------------------- registries
/** @type {Map<string, Hydra>} */
const hydras = new Map();
const projectiles = [];
const hazards = [];
const cinematics = new Map(); // playerId -> owner tag
const activeDeaths = new Set();

// ---------------------------------------------------------------- the boss
class Hydra {
  constructor(e) {
    this.e = e;
    this.id = e.id;
    this.def = BOSSES[e.typeId] ?? BOSSES[HYDRA];
    this.poses = POSE_SETS[this.def.key] ?? POSE_SETS.vorthanax;
    this.partDefs = PART_SETS[this.def.key] ?? PART_SETS.vorthanax;
    this.dim = e.dimension;
    this.t = 0;
    this.state = "fight";
    this.mode = MODE.FLY;
    this.action = ACT.NONE;
    this.actT = 0;
    this.rot = safe(() => e.getRotation()) ?? { x: 0, y: 0 };
    this.yaw = this.rot.y;
    this.vel = V(0, 0, 0);
    this.target = undefined;
    this.aggro = new Map();
    this.phase = clamp(safe(() => e.getProperty(P_PHASE)) ?? 1, 0, 3) || 1;
    const home = safe(() => e.getDynamicProperty("vtx:home"));
    this.home = home && typeof home === "object" ? home : e.location;
    this.parts = new Map();
    this.cool = {};
    this.recent = [];
    this.nextAttack = 80;
    this.attack = undefined;
    this.grounded = false;
    this.groundTime = 0;
    this.landSpot = undefined;
    this.nextLanding = 500;
    this.orbitDir = Math.random() < 0.5 ? 1 : -1;
    this.orbitR = rand(22, 30);
    this.alt = rand(15, 20);
    this.lastPos = e.location;
    this.stuck = 0;
    this.escape = 0;
    this.noLos = 0;
    this.anchors = null;
    this.speedMul = 1.0;
    this.crystalCap = 1.0;
    this.desired = { vel: V(0, 0, 0), face: undefined, mode: MODE.FLY };
    this.transitionT = 0;
    this.intro = undefined;
  }

  get pos() { return this.e.location; }
  get body() { return add(this.e.location, V(0, this.def.bodyY, 0)); }

  setMode(m) {
    if (this.mode !== m) { this.mode = m; safe(() => this.e.setProperty(P_MODE, m)); }
  }
  setAction(a) {
    this.action = a;
    this.actT = 0;
    safe(() => this.e.setProperty(P_ACT, a));
  }
  setPhase(p) {
    this.phase = p;
    safe(() => this.e.setProperty(P_PHASE, p));
  }
  hp() { return safe(() => this.e.getComponent("minecraft:health")?.currentValue) ?? this.def.maxHp; }

  /** anchor (part / mouth) world position from the baked pose tables */
  anchor(idx) {
    const a = this.anchors;
    if (!a) return this.body;
    const k = this.def.partScale, p = a[idx];
    return add(this.pos, localToWorld(k === 1 ? p : [p[0] * k, p[1] * k, p[2] * k], this.yaw));
  }
  mouth(side) { return this.anchor(this.partDefs.length + MOUTHS.indexOf(side)); }

  // ------------------------------------------------------------ main tick
  tick() {
    const e = this.e;
    this.t++;
    this.actT++;
    this.dim = e.dimension;
    this.updatePose();
    if (this.state === "intro") {
      tickIntro(this);
      this.applyMotion();
      this.updateParts();
      return;
    }
    if (this.state === "transition") {
      this.tickTransition();
      this.applyMotion();
      this.updateParts();
      return;
    }
    this.checkPhase();
    if (this.t % 10 === 0) this.pickTarget();
    this.healFromCrystals();
    this.think();
    this.applyMotion();
    this.updateParts();
  }

  // ------------------------------------------------------------ targeting
  pickTarget() {
    const dim = this.dim;
    const here = this.body;
    let best, bestScore = -1;
    const cands = [];
    for (const p of safe(() => dim.getPlayers({ location: here, maxDistance: 110 })) ?? []) {
      if (isTargetablePlayer(p)) cands.push(p);
    }
    if (this.t % 40 === 0 || cands.length === 0) {
      for (const k of safe(() => dim.getEntities({ location: here, maxDistance: 96, excludeFamilies: OURS, excludeTypes: SKIP_TYPES })) ?? []) {
        if (k.typeId !== "minecraft:player" && (isKaiju(k) || (this.aggro.get(k.id) ?? 0) > 0)) cands.push(k);
      }
    }
    const rivals = new Set();
    for (const b of rivalTargets(this.e, 160)) { cands.push(b.e); rivals.add(b.e.id); }   // Kaiju Rivalry
    for (const c of cands) {
      const d = dist(c.location, here);
      let s = 120 / (d + 12);
      s += (this.aggro.get(c.id) ?? 0) * 0.6;
      if (this.target && c.id === this.target.id) s += 4;
      if (rivals.has(c.id)) s *= 1.2;
      else if (c.typeId !== "minecraft:player") s *= isKaiju(c) ? 0.9 : 0.4;
      if (s > bestScore) { bestScore = s; best = c; }
    }
    this.target = best;
    for (const [k, v] of this.aggro) this.aggro.set(k, v * 0.97);
    if (this.target) {
      const eye = this.mouth("c");
      const tc = centerOf(this.target);
      const d = dist(eye, tc);
      const seen = rayDist(dim, eye, norm(sub(tc, eye)), d) >= d - 1.5;
      this.noLos = seen ? 0 : this.noLos + 10;
    }
  }
  targetPos() {
    return this.target && valid(this.target) ? this.target.location : this.home;
  }
  /** predicted target position after `ticks` */
  lead(ticks) {
    if (!this.target || !valid(this.target)) return this.home;
    const v = safe(() => this.target.getVelocity()) ?? V(0, 0, 0);
    return add(this.target.location, mul(V(v.x, Math.max(-0.5, v.y), v.z), ticks));
  }

  // ------------------------------------------------------------ phases
  checkPhase() {
    const f = this.hp() / this.def.maxHp;
    if (this.phase === 1 && f <= 0.66) this.beginTransition(2);
    else if (this.phase === 2 && f <= 0.33) this.beginTransition(3);
  }
  beginTransition(to) {
    this.state = "transition";
    this.transitionT = 0;
    this.toPhase = to;
    this.attack = undefined;
    safe(() => this.e.triggerEvent(`${NS}:make_invulnerable`));
    this.setAction(this.grounded ? ACT.PHASE_ROAR : ACT.ROAR);
    this.setMode(this.grounded ? MODE.GROUND : MODE.HOVER);
    this.desired = { vel: V(0, 0, 0), face: this.target ? yawTo(this.pos, this.targetPos()) : this.yaw, mode: this.mode };
    const [title, sub2] = to === 2 ? this.def.stage2 : this.def.stage3;
    for (const p of safe(() => this.dim.getPlayers({ location: this.pos, maxDistance: 128 })) ?? []) {
      safe(() => p.onScreenDisplay.setTitle(title, { subtitle: sub2, fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 15 }));
    }
    roarSound(this, 1.0);
    sound(this.dim, "vorthanax.phase_shriek", this.body, 10, this.def.key === "pyrathrax" ? 0.85 : 1.0);
  }
  tickTransition() {
    const t = ++this.transitionT;
    const dim = this.dim;
    this.desired.vel = V(0, 0, 0);
    if (t === 12 || t === 30) roarSound(this, t === 12 ? 0.9 : 0.75);
    if (t === 18) {
      this.setPhase(this.toPhase);
      shake(dim, this.pos, 80, 0.8, 2.5);
      particle(dim, fxId(this, "phase"), this.body);
      sound(dim, "vorthanax.boom", this.body, 6, 0.7);
      for (const v of victims(dim, this.body, 18)) { knock(v, this.body, 2.4, 0.8); hurt(this, v, 4); }
    }
    if (t === 24 && this.toPhase === 2 && this.def.crystals) spawnCrystals(this);
    if (t >= 30 && t % 3 === 0) particle(dim, fxId(this, "spark"), add(this.body, V(rand(-6, 6), rand(-2, 6), rand(-6, 6))));
    if (t >= 84) {
      this.state = "fight";
      this.setAction(ACT.NONE);
      safe(() => this.e.triggerEvent(`${NS}:make_vulnerable`));
      this.speedMul = this.phase >= 3 ? 1.25 : this.phase === 2 ? 1.1 : 1.0;
      this.nextAttack = 20;
    }
  }

  healFromCrystals() {
    if (this.t % 10 !== 0) return;
    const crystals = safe(() => this.dim.getEntities({ type: CRYSTAL, location: this.pos, maxDistance: 96 })) ?? [];
    if (crystals.length === 0) return;
    const hc = safe(() => this.e.getComponent("minecraft:health"));
    if (!hc) return;
    const M = this.def.maxHp;
    const cap = this.phase === 2 ? 0.66 * M : this.phase === 3 ? 0.33 * M : M;
    if (hc.currentValue < cap) safe(() => hc.setCurrentValue(Math.min(cap, hc.currentValue + 2.0 * crystals.length)));
    for (const c of crystals) {
      const a = add(c.location, V(0, 2.4, 0));
      const b = this.body;
      const steps = Math.min(24, Math.floor(dist(a, b) / 2.5));
      for (let i = 0; i <= steps; i++) particle(this.dim, `${NS}:crystal_beam`, lerpV(a, b, i / steps));
    }
  }

  // ------------------------------------------------------------ brain
  think() {
    for (const k in this.cool) if (this.cool[k] > 0) this.cool[k]--;
    // leash: never wander far from the summoning ground
    if (hdist(this.pos, this.home) > 120) {
      this.target = undefined;
      this.attack = undefined;
      if (this.grounded) this.takeOff();
    }
    if (this.attack) {
      const done = this.attack.def.tick(this, this.attack);
      this.attack.t++;
      if (done || this.attack.t > 400) this.endAttack();
      return;
    }
    if (this.grounded) this.groundMove();
    else if (this.landSpot) this.landingMove();
    else this.airMove();
    if (!this.landSpot && --this.nextAttack <= 0 && this.target) this.chooseAttack();
    if (!this.grounded && !this.landSpot && --this.nextLanding <= 0 && this.target) this.planLanding();
  }

  endAttack() {
    const a = this.attack;
    this.attack = undefined;
    if (a && a.def.end) a.def.end(this, a);
    if (this.action !== ACT.NONE) this.setAction(ACT.NONE);
    const base = this.phase >= 3 ? 26 : this.phase === 2 ? 40 : 55;
    this.nextAttack = randInt(base, base + 35);
  }

  chooseAttack() {
    const tgt = this.target;
    if (!tgt || !valid(tgt)) return;
    const d = hdist(this.pos, tgt.location);
    const dy = tgt.location.y - this.pos.y;
    const tgtAir = !safe(() => tgt.isOnGround);
    let total = 0;
    /** @type {any[]} */
    const pool = [];
    for (const [name, def] of Object.entries(ATTACKS)) {
      if (!def.phases.includes(this.phase)) continue;
      if (def.bosses && !def.bosses.includes(this.def.key)) continue;
      if (this.grounded ? !def.ground : !def.air) continue;
      if ((this.cool[name] ?? 0) > 0) continue;
      if (d < def.range[0] || d > def.range[1]) continue;
      if (def.when && !def.when(this, tgt, d)) continue;
      let w = def.w;
      if (this.noLos > 60 && def.indirect) w *= 3;
      if (d > 30 && def.ranged) w *= 1.5;
      if (tgtAir && dy > 6 && def.antiAir) w *= 2;
      if (this.recent.includes(name)) w *= this.recent[this.recent.length - 1] === name ? 0.15 : 0.45;
      pool.push([name, def, w]);
      total += w;
    }
    if (pool.length === 0) { this.nextAttack = 20; return; }
    let r = Math.random() * total;
    for (const [name, def, w] of pool) {
      r -= w;
      if (r <= 0) {
        this.attack = { name, def, t: 0, data: {} };
        this.cool[name] = Math.round(def.cd * (this.phase >= 3 ? 0.7 : this.phase === 2 ? 0.85 : 1));
        this.recent.push(name);
        if (this.recent.length > 3) this.recent.shift();
        def.start(this, this.attack);
        return;
      }
    }
  }

  // ------------------------------------------------------------ movement intents
  airMove() {
    const tp = this.targetPos();
    const g = groundBelow(this.dim, tp, 64);
    const baseY = g ? Math.max(g.y, tp.y) : tp.y;
    const here = this.pos;
    // orbit: aim at a point further along the circle
    const ang = Math.atan2(here.z - tp.z, here.x - tp.x) + this.orbitDir * 0.55;
    const r = this.target ? this.orbitR : 34;
    const goal = V(tp.x + Math.cos(ang) * r, baseY + this.alt, tp.z + Math.sin(ang) * r);
    if (this.t % 200 === 0) {
      if (Math.random() < 0.35) this.orbitDir *= -1;
      this.orbitR = rand(20, 32);
      this.alt = rand(13, 21);
    }
    const speed = (this.target ? 0.62 : 0.36) * this.speedMul;
    // beat the wings, then soar for a while (only when not climbing)
    const soar = Math.floor(this.t / 70) % 3 === 2 && goal.y - here.y < 2;
    this.desired = { vel: mul(norm(sub(goal, here)), speed), face: undefined, mode: soar ? MODE.GLIDE : MODE.FLY };
  }
  /** hover in front of the target, facing it (breath / beam positioning) */
  hoverAt(distance, height, strafe = 0) {
    const tp = this.targetPos();
    const here = this.pos;
    const away = norm(V(here.x - tp.x, 0, here.z - tp.z));
    const side = rotY(away, 90);
    const g = groundBelow(this.dim, tp, 64);
    const baseY = g ? Math.max(g.y, tp.y) : tp.y;
    const goal = add(V(tp.x, baseY + height, tp.z), add(mul(away, distance), mul(side, strafe)));
    const delta = sub(goal, here);
    const sp = Math.min(0.5 * this.speedMul, len(delta) * 0.08);
    this.desired = { vel: mul(norm(delta), sp), face: yawTo(here, tp), mode: MODE.HOVER };
  }
  groundMove() {
    this.groundTime--;
    const tp = this.targetPos();
    const here = this.pos;
    const d = hdist(here, tp);
    const tooHigh = this.target && tp.y - here.y > 9;
    if (this.groundTime <= 0 || !this.target || d > 46 || tooHigh) { this.takeOff(); return; }
    const face = yawTo(here, tp);
    let vel = V(0, 0, 0);
    let mode = MODE.GROUND;
    if (d > 13 && Math.abs(wrapDeg(face - this.yaw)) < 50) {
      const fwd = dirFromYaw(this.yaw);
      const step = add(here, mul(fwd, 4));
      const g = groundBelow(this.dim, add(step, V(0, 6, 0)), 16);
      if (g && !g.liquid && Math.abs(g.y - here.y) < 3.5) {
        vel = mul(V(fwd.x, 0, fwd.z), 0.17 * this.speedMul);
        mode = MODE.WALK;
      } else if (!g || g.liquid) { this.takeOff(); return; }
    }
    this.desired = { vel, face, mode };
  }
  planLanding() {
    this.nextLanding = this.phase >= 3 ? randInt(500, 700) : this.phase === 2 ? randInt(650, 900) : randInt(420, 620);
    const tp = this.targetPos();
    const spots = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rand(-0.2, 0.2);
      const r = rand(12, 18);
      const p = V(tp.x + Math.cos(a) * r, tp.y + 30, tp.z + Math.sin(a) * r);
      const g = groundBelow(this.dim, p, 60);
      if (!g || g.liquid) continue;
      // flat enough + open sky
      let ok = true;
      for (const [ox, oz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
        const g2 = groundBelow(this.dim, V(p.x + ox, p.y, p.z + oz), 60);
        if (!g2 || g2.liquid || Math.abs(g2.y - g.y) > 2.5) { ok = false; break; }
      }
      if (!ok) continue;
      if (rayDist(this.dim, V(p.x, g.y + 2, p.z), V(0, 1, 0), 26) < 24) continue;
      spots.push(V(p.x, g.y, p.z));
    }
    if (spots.length === 0) return;
    spots.sort((a, b) => dist(a, this.pos) - dist(b, this.pos));
    this.landSpot = spots[0];
    this.landStart = this.t;
  }
  landingMove() {
    const s = this.landSpot;
    const here = this.pos;
    const flat = hdist(here, s);
    const above = here.y - s.y;
    const face = this.target ? yawTo(here, this.targetPos()) : undefined;
    if (flat < 2.5 && above < 1.2) {
      this.landSpot = undefined;
      this.grounded = true;
      this.groundTime = this.phase >= 3 ? randInt(220, 320) : randInt(280, 420);
      this.setMode(MODE.GROUND);
      this.setAction(ACT.STOMP);
      landingImpact(this);
      this.nextAttack = 24;
      this.desired = { vel: V(0, 0, 0), face, mode: MODE.GROUND };
      return;
    }
    let goal = V(s.x, s.y + (flat > 10 ? 10 : 0), s.z);
    const delta = sub(goal, here);
    const sp = clamp(len(delta) * 0.07, 0.18, 0.55);
    this.desired = { vel: mul(norm(delta), sp), face: flat < 14 ? face : undefined, mode: flat < 18 ? MODE.HOVER : MODE.FLY };
    if (this.t - (this.landStart ?? this.t) > 320) this.landSpot = undefined; // give up on unreachable spots
  }
  takeOff() {
    this.grounded = false;
    this.landSpot = undefined;
    this.setMode(MODE.HOVER);
    this.escape = 30;
    this.vel = V(0, 0.5, 0);
    sound(this.dim, "vorthanax.flap", this.body, 6, 0.6);
    particle(this.dim, `${NS}:dust_ring`, this.pos);
  }

  // ------------------------------------------------------------ physics / steering
  applyMotion() {
    const e = this.e;
    const dim = this.dim;
    const here = this.pos;
    const want = this.desired;
    let v = want.vel;
    const grounded = this.grounded && this.state === "fight";
    if (this.state === "fight" && !this.grounded) {
      // terrain & obstacle avoidance
      const center = this.body;
      const sp = len(v);
      const hsp = hlen(v);
      const finalApproach = this.landSpot && hdist(here, this.landSpot) < 14;
      if (hsp > 0.05 && !finalApproach) {
        // feelers scan horizontally; climbing / descending is handled by the altitude floor below
        const dir = norm(V(v.x, 0, v.z));
        const look = 8 + sp * 24;
        const fwd = rayDist(dim, center, dir, look);
        if (fwd < look - 0.5) {
          let bestDir = dir, bestD = fwd;
          for (const ang of [35, -35, 70, -70]) {
            const dd = norm(rotY(dir, ang));
            const k = rayDist(dim, center, dd, look);
            if (k > bestD) { bestD = k; bestDir = dd; }
          }
          const up = norm(add(dir, V(0, 1.2, 0)));
          const ku = rayDist(dim, center, up, look);
          if (ku > bestD) { bestD = ku; bestDir = up; }
          v = add(mul(bestDir, sp), V(0, Math.max(v.y, 0) + 0.25, 0));
        }
      }
      // altitude floor (feet must stay above ground) and ceiling
      const g = groundBelow(dim, add(center, mul(v, 12)), 40);
      const gHere = groundBelow(dim, center, 40);
      const floorY = Math.max(g ? g.y : -999, gHere ? gHere.y : -999);
      const minY = floorY + (this.landSpot ? 0 : 3.5);
      if (here.y < minY) v = V(v.x, Math.max(v.y, Math.min(0.6, (minY - here.y) * 0.25)), v.z);
      const ceil = rayDist(dim, center, V(0, 1, 0), 16);
      if (ceil < 14) v = V(v.x, Math.min(v.y, -0.15), v.z);
      // stuck detection
      if (dist(here, this.lastPos) < 0.04 && len(want.vel) > 0.15) this.stuck++;
      else this.stuck = Math.max(0, this.stuck - 1);
      if (this.stuck > 30) { this.escape = 40; this.stuck = 0; this.orbitDir *= -1; }
      if (this.escape > 0) { this.escape--; v = add(mul(v, 0.4), V(0, 0.55, 0)); }
    }
    if (grounded) {
      const gHere = groundBelow(dim, add(here, V(0, 3, 0)), 12);
      const gy = gHere ? gHere.y : here.y;
      v = V(v.x, clamp((gy - here.y) * 0.5, -0.6, 0.4), v.z);
    }
    // smooth acceleration
    const acc = this.state === "fight" ? (this.mode === MODE.DIVE ? 0.25 : 0.12) : 0.2;
    this.vel = lerpV(this.vel, v, acc);
    safe(() => { e.clearVelocity(); e.applyImpulse(this.vel); });
    // facing
    let face = want.face;
    if (face === undefined) {
      if (hlen(this.vel) > 0.06) face = yawTo(V(0, 0, 0), this.vel);
      else face = this.yaw;
    }
    const maxTurn = this.mode === MODE.DIVE ? 6 : grounded ? 3.2 : 4.5;
    this.yaw = wrapDeg(this.yaw + clamp(wrapDeg(face - this.yaw), -maxTurn, maxTurn));
    safe(() => e.setRotation({ x: 0, y: this.yaw }));
    if (want.mode !== undefined && this.state === "fight") this.setMode(want.mode);
    this.lastPos = here;
  }

  // ------------------------------------------------------------ pose & hitboxes
  updatePose() {
    const modeKey = this.mode === MODE.WALK ? MODE.GROUND : this.mode;
    let key = `${modeKey}:${this.action}`;
    const P = this.poses;
    let tab = P[key];
    if (!tab) tab = P[`${modeKey}:0`] ?? P["0:0"];
    const frame = tab[Math.min(tab.length - 1, Math.floor(this.actT / 2))];
    if (!this.anchors) { this.anchors = frame.map((p) => p.slice()); return; }
    for (let i = 0; i < frame.length; i++) {
      const a = this.anchors[i], b = frame[i];
      a[0] += (b[0] - a[0]) * 0.35; a[1] += (b[1] - a[1]) * 0.35; a[2] += (b[2] - a[2]) * 0.35;
    }
  }
  updateParts() {
    if (this.state === "dead") return;
    const dim = this.dim;
    const ownerTag = `vtxo:${this.id}`;
    for (let i = 0; i < this.partDefs.length; i++) {
      const def = this.partDefs[i];
      let part = this.parts.get(def.name);
      const c = this.anchor(i);
      const loc = V(c.x, c.y - def.h / 2, c.z);
      if (!valid(part)) {
        if (this.t % 20 !== i % 20) continue; // stagger respawns
        part = safe(() => dim.spawnEntity(PART, loc));
        if (!part) continue;
        safe(() => part.addTag(ownerTag));
        safe(() => part.addTag(`vtxn:${def.name}`));
        safe(() => part.triggerEvent(`${NS}:size_${def.cls}`));
        safe(() => part.addEffect("invisibility", 20000000, { amplifier: 0, showParticles: false }));
        this.parts.set(def.name, part);
      }
      safe(() => part.teleport(loc, { dimension: dim, keepVelocity: false, checkForBlocks: false }));
    }
  }
  removeParts() {
    for (const p of this.parts.values()) if (valid(p)) safe(() => p.remove());
    this.parts.clear();
    for (const d of DIMS) {
      for (const p of safe(() => world.getDimension(d).getEntities({ type: PART, tags: [`vtxo:${this.id}`] })) ?? []) safe(() => p.remove());
    }
  }
}

// ---------------------------------------------------------------- sounds
function roarSound(h, pitch = 1.0) {
  const l = h.body;
  sound(h.dim, "vorthanax.roar.low", l, 8, 0.95 * pitch);
  sound(h.dim, "vorthanax.roar.beast", l, 8, 1.0 * pitch);
  sound(h.dim, "vorthanax.roar.deep", l, 8, 1.0 * pitch);
  // the hydra's own voice layered over the vanilla bed
  sound(h.dim, h.def && h.def.key === "pyrathrax" ? "vorthanax.roar_hell" : "vorthanax.roar_alpha", l, 10, pitch);
}

// ---------------------------------------------------------------- attacks
/** @type {Record<string, any>} */
const ATTACKS = {
  hellfire: {
    air: true, ground: true, phases: [1, 2, 3], w: 10, cd: 220, range: [6, 34],
    start(h, a) { a.data.side = "r"; },
    tick(h, a) { return breathTick(h, a, "r"); },
  },
  ender_acid: {
    air: true, ground: true, phases: [1, 2, 3], w: 9, cd: 240, range: [6, 34], indirect: false,
    start(h, a) { a.data.side = "l"; a.data.pools = 0; },
    tick(h, a) { return breathTick(h, a, "l"); },
  },
  void_barrage: {
    air: true, ground: true, phases: [1, 2, 3], w: 11, cd: 150, range: [8, 60], ranged: true, antiAir: true,
    start(h, a) { a.data.volleys = h.phase >= 2 ? 2 : 1; h.setAction(ACT.SPIT); },
    tick(h, a) {
      if (!h.grounded) h.hoverAt(22, 13, Math.sin(h.t / 30) * 6);
      else h.desired = { vel: V(0, 0, 0), face: yawTo(h.pos, h.targetPos()), mode: MODE.GROUND };
      const t = a.t % 40;
      if (t === 0) h.setAction(ACT.SPIT);
      const heads = { 5: "l", 13: "c", 21: "r" };
      if (heads[t]) fireOrb(h, heads[t]);
      if (t === 34) {
        h.setAction(ACT.NONE);
        a.data.volleys--;
        if (a.data.volleys <= 0) return true;
      }
      return false;
    },
  },
  dive_bomb: {
    air: true, ground: false, phases: [1, 2, 3], w: 8, cd: 320, range: [14, 80], antiAir: false,
    start(h, a) { a.data.stage = 0; },
    tick(h, a) { return diveTick(h, a); },
    end(h) { h.setMode(MODE.FLY); },
  },
  meteor_storm: {
    air: true, ground: true, phases: [2, 3], w: 8, cd: 460, range: [0, 70], indirect: true,
    start(h) { },
    tick(h, a) {
      return skyCallTick(h, a, {
        fire(hh) {
          const n = hh.phase >= 3 ? 16 : 11;
          for (let i = 0; i < n; i++) {
            const tgt = i % 3 === 0 ? hh.lead(30) : add(hh.targetPos(), V(rand(-14, 14), 0, rand(-14, 14)));
            hazards.push({ kind: "meteor", h: hh, dim: hh.dim, at: tgt, t: -i * 6, hit: false });
          }
        },
      });
    },
  },
  lightning: {
    air: true, ground: true, phases: [2, 3], w: 7, cd: 330, range: [0, 70], indirect: true,
    start(h) { sound(h.dim, "vorthanax.thunder", h.body, 6, 0.8); },
    tick(h, a) {
      return skyCallTick(h, a, {
        len: 60,
        fire(hh) {
          const players = (safe(() => hh.dim.getPlayers({ location: hh.pos, maxDistance: 70 })) ?? []).filter(isTargetablePlayer);
          const list = players.length ? players : (hh.target ? [hh.target] : []);
          let k = 0;
          for (const p of list) {
            const strikes = hh.phase >= 3 ? 4 : 3;
            for (let i = 0; i < strikes; i++) {
              const at = i === 0 ? p.location : add(p.location, V(rand(-6, 6), 0, rand(-6, 6)));
              hazards.push({ kind: "bolt", h: hh, dim: hh.dim, at, t: -(k++ * 7 + i * 9) });
            }
          }
        },
      });
    },
  },
  rift_lightning: {
    air: true, ground: true, phases: [2, 3], w: 12, cd: 300, range: [6, 52], ranged: true, antiAir: true,
    start(h) { },
    tick(h, a) { return riftLightningTick(h, a); },
  },
  rift_fall: {
    air: true, ground: true, phases: [3], w: 7, cd: 640, range: [0, 80], indirect: true,
    start(h) { },
    tick(h, a) {
      return skyCallTick(h, a, {
        len: 110,
        fire(hh) {
          titleAll(hh.dim, hh.pos, 90, " ", hh.def.key === "pyrathrax" ? "§c§lTHE SKY IS FALLING" : "§d§lTHE RIFT IS FALLING", 30);
          const list = victims(hh.dim, hh.pos, 80);
          let k = 0;
          for (const p of list.slice(0, 8)) {
            for (let i = 0; i < 5; i++) {
              const at = add(p.location, V(rand(-9, 9), 0, rand(-9, 9)));
              hazards.push({ kind: i % 2 ? "bolt" : "meteor", h: hh, dim: hh.dim, at, t: -(k++ * 5) });
            }
          }
          for (let i = 0; i < 10; i++) {
            hazards.push({ kind: "meteor", h: hh, dim: hh.dim, at: add(hh.home, V(rand(-28, 28), 0, rand(-28, 28))), t: -i * 7 });
          }
        },
      });
    },
  },
  eruption: {
    air: true, ground: true, phases: [1, 2, 3], w: 10, cd: 260, range: [0, 60], indirect: true, bosses: ["pyrathrax"],
    start(h) { },
    tick(h, a) { return eruptionTick(h, a); },
  },
  tri_beam: {
    air: true, ground: true, phases: [3], w: 10, cd: 380, range: [10, 44], ranged: true,
    start(h, a) { h.setAction(ACT.BEAM); a.data.side = rand(-1, 1) < 0 ? -1 : 1; sound(h.dim, "vorthanax.charge", h.body, 6, 0.6); },
    tick(h, a) { return beamTick(h, a); },
  },
  black_hole: {
    air: true, ground: true, phases: [3], w: 6, cd: 560, range: [6, 44], indirect: true, bosses: ["vorthanax"],
    start(h) { h.setAction(ACT.ROAR); roarSound(h, 0.7); },
    tick(h, a) {
      holdOrHover(h, 22, 12);
      if (a.t === 24) {
        const tp = h.targetPos();
        const mid = lerpV(h.pos, tp, 0.55);
        const g = groundBelow(h.dim, add(mid, V(0, 20, 0)), 60);
        hazards.push({ kind: "hole", h, dim: h.dim, at: V(mid.x, (g ? g.y : mid.y) + 3, mid.z), t: 0 });
      }
      return a.t > 60;
    },
  },
  tri_bite: {
    air: false, ground: true, phases: [1, 2, 3], w: 13, cd: 70, range: [0, 15],
    when: (h, t) => Math.abs(wrapDeg(yawTo(h.pos, t.location) - h.yaw)) < 70,
    start(h) { h.setAction(ACT.BITE); },
    tick(h, a) {
      h.desired = { vel: V(0, 0, 0), face: yawTo(h.pos, h.targetPos()), mode: MODE.GROUND };
      const bites = { 9: "l", 16: "c", 23: "r" };
      if (bites[a.t]) {
        const m = h.mouth(bites[a.t]);
        sound(h.dim, "vorthanax.bite", m, 4, 0.7);
        particle(h.dim, fxId(h, "flash"), m);
        for (const v of victims(h.dim, m, 4.6)) { hurt(h, v, 15); knock(v, h.body, 1.0, 0.35); }
      }
      return a.t > 36;
    },
  },
  tail_sweep: {
    air: false, ground: true, phases: [1, 2, 3], w: 9, cd: 120, range: [0, 18],
    when: (h, t) => Math.abs(wrapDeg(yawTo(h.pos, t.location) - h.yaw)) > 70 || Math.random() < 0.25,
    start(h) { h.setAction(ACT.TAIL); sound(h.dim, "vorthanax.whoosh", h.body, 5, 0.6); },
    tick(h, a) {
      h.desired = { vel: V(0, 0, 0), face: undefined, mode: MODE.GROUND };
      if (a.t === 18) {
        const hip = add(h.pos, localToWorld([0, 6, -8], h.yaw));
        for (const v of victims(h.dim, hip, 17)) {
          const ang = Math.abs(wrapDeg(yawTo(h.pos, v.location) - h.yaw));
          if (ang < 60 && hdist(v.location, h.pos) < 9) continue; // the jaws handle the front
          hurt(h, v, 13);
          knock(v, hip, 3.2, 0.9);
        }
        shake(h.dim, hip, 30, 0.4, 0.6);
        for (let i = 0; i < 10; i++) particle(h.dim, `${NS}:dust`, add(hip, rotY(V(0, -5, 12), i * 36)));
      }
      return a.t > 36;
    },
  },
  ground_slam: {
    air: false, ground: true, phases: [1, 2, 3], w: 8, cd: 200, range: [0, 18],
    start(h) { h.setAction(ACT.STOMP); },
    tick(h, a) {
      h.desired = { vel: V(0, 0, 0), face: yawTo(h.pos, h.targetPos()), mode: MODE.GROUND };
      if (a.t === 16) {
        const front = add(h.pos, localToWorld([0, 0, 4], h.yaw));
        hazards.push({ kind: "wave", h, dim: h.dim, at: front, t: 0, r: 2, max: h.phase >= 3 ? 24 : 18, hitIds: new Set() });
        sound(h.dim, "vorthanax.boom", front, 7, 0.55);
        shake(h.dim, front, 60, 0.9, 1.2);
        particle(h.dim, `${NS}:shockwave`, add(front, V(0, 0.3, 0)));
      }
      return a.t > 32;
    },
  },
  roar: {
    air: true, ground: true, phases: [1, 2, 3], w: 4, cd: 420, range: [0, 22],
    start(h) { h.setAction(ACT.ROAR); },
    tick(h, a) {
      holdOrHover(h, 18, 10);
      if (a.t === 18) {
        roarSound(h, 1.0);
        shake(h.dim, h.body, 50, 0.6, 1.5);
        for (const v of victims(h.dim, h.body, 22)) {
          knock(v, h.body, 1.6, 0.4);
          hurt(h, v, 3, EntityDamageCause.magic);
          safe(() => v.addEffect("slowness", 70, { amplifier: 1 }));
          safe(() => v.addEffect("weakness", 70, { amplifier: 0 }));
        }
      }
      return a.t > 64;
    },
  },
};

function holdOrHover(h, d, ht) {
  if (h.grounded) h.desired = { vel: V(0, 0, 0), face: yawTo(h.pos, h.targetPos()), mode: MODE.GROUND };
  else h.hoverAt(d, ht);
}

function breathTick(h, a, side) {
  const act = side === "l" ? ACT.BREATH_L : side === "r" ? ACT.BREATH_R : ACT.BREATH_C;
  const hellSide = h.def.sideFlame[side] === "hell";
  const prep = 14, dur = 54;
  if (!h.grounded) h.hoverAt(17, 11, Math.sin(h.t / 25) * 5);
  else h.desired = { vel: V(0, 0, 0), face: yawTo(h.pos, h.targetPos()), mode: MODE.GROUND };
  if (a.t === 0) { a.data.aim = h.lead(12); }
  if (a.t === prep) {
    h.setAction(act);
    sound(h.dim, hellSide ? "vorthanax.breath.fire" : "vorthanax.breath.void", h.mouth(side), 6, 0.8);
  }
  if (a.t < prep) {
    particle(h.dim, hellSide ? `${NS}:hell_ember` : `${NS}:void_spark`, h.mouth(side));
    return false;
  }
  // slowly track the target (it can be dodged)
  const tp = h.target && valid(h.target) ? centerOf(h.target) : add(h.home, V(0, 1, 0));
  a.data.aim = lerpV(a.data.aim, tp, 0.06);
  const m = h.mouth(side);
  const dir = norm(sub(a.data.aim, m));
  const range = 30;
  // visuals: stream of flame puffs along the cone
  const pid = hellSide ? `${NS}:hell_flame` : `${NS}:void_flame`;
  for (let i = 0; i < 6; i++) {
    const d = rand(1, range * Math.min(1, (a.t - prep) / 8));
    const spread = d * 0.12;
    particle(h.dim, pid, add(add(m, mul(dir, d)), V(rand(-spread, spread), rand(-spread, spread), rand(-spread, spread))));
  }
  // where the stream meets the ground / a wall
  const reach = rayDist(h.dim, m, dir, range);
  const impact = add(m, mul(dir, reach));
  if (a.t % 3 === 0) particle(h.dim, hellSide ? `${NS}:hell_burst` : `${NS}:void_burst_small`, impact);
  if (a.t % 10 === 0) {
    for (const v of victims(h.dim, lerpV(m, impact, 0.5), reach / 2 + 3)) {
      const to = sub(centerOf(v), m);
      const dl = len(to);
      if (dl > reach + 2) continue;
      const cos = (to.x * dir.x + to.y * dir.y + to.z * dir.z) / (dl + 1e-6);
      if (cos < Math.cos((16 * Math.PI) / 180)) continue;
      if (hellSide) hurt(h, v, 4.5, EntityDamageCause.fire, 5);
      else hurt(h, v, 4.0, EntityDamageCause.magic);
    }
  }
  if ((side === "l" || h.def.key !== "vorthanax") && reach < range - 0.5 && a.t % 16 === 0 && (a.data.pools ?? 0) < 4) {
    a.data.pools = (a.data.pools ?? 0) + 1;
    const g = groundBelow(h.dim, add(impact, V(0, 2, 0)), 10);
    hazards.push({ kind: "acid", h, dim: h.dim, at: V(impact.x, g ? g.y + 0.2 : impact.y, impact.z), t: 0, life: 170, magma: hellSide });
  }
  return a.t >= prep + dur;
}

function fireOrb(h, side) {
  const m = h.mouth(side);
  const dist0 = h.target ? dist(m, h.target.location) : 20;
  const aim = add(h.lead(dist0 / 1.1), V(0, 1, 0));
  const vel = mul(norm(sub(aim, m)), 1.1);
  projectiles.push({ h, dim: h.dim, pos: m, vel, life: 90, kind: "orb", homing: h.phase >= 2 ? 0.025 : 0.012 });
  sound(h.dim, "vorthanax.shoot", m, 5, side === "c" ? 0.6 : 0.75);
  particle(h.dim, fxId(h, "burstS"), m);
}

function diveTick(h, a) {
  const d = a.data;
  if (d.stage === 0) {
    // climb up and away for the run
    const tp = h.targetPos();
    const away = norm(V(h.pos.x - tp.x, 0, h.pos.z - tp.z));
    const g = groundBelow(h.dim, tp, 64);
    const goal = add(V(tp.x, (g ? g.y : tp.y) + 30, tp.z), mul(away, 34));
    h.desired = { vel: mul(norm(sub(goal, h.pos)), 0.7 * h.speedMul), face: undefined, mode: MODE.FLY };
    if (dist(goal, h.pos) < 8 || a.t > 70) {
      d.stage = 1; d.t0 = a.t;
      roarSound(h, 1.1);
      for (const p of safe(() => h.dim.getPlayers({ location: h.pos, maxDistance: 80 })) ?? []) {
        safe(() => p.onScreenDisplay.setActionBar("§c§l!! THE HYDRA IS DIVING !!"));
      }
    }
    return false;
  }
  if (d.stage === 1) {
    if (!d.aim) d.aim = add(h.lead(22), V(0, -1, 0));
    h.setMode(MODE.DIVE);
    const to = sub(d.aim, h.pos);
    const sp = 1.45 * h.speedMul;
    h.desired = { vel: mul(norm(to), sp), face: yawTo(h.pos, d.aim), mode: MODE.DIVE };
    if (a.t % 2 === 0) particle(h.dim, fxId(h, "trail"), h.body);
    for (const v of [...victims(h.dim, h.body, 9), ...victims(h.dim, h.pos, 6)]) {
      if (d.hit && d.hit.has(v.id)) continue;
      (d.hit ??= new Set()).add(v.id);
      hurt(h, v, 15);
      knock(v, h.body, 2.6, 1.0);
    }
    const g = groundBelow(h.dim, h.pos, 12);
    if (len(to) < 4 || (g && h.pos.y - g.y < 2.5) || a.t - d.t0 > 70) {
      d.stage = 2; d.t1 = a.t;
      if (g && h.pos.y - g.y < 5) {
        landingImpact(h);
      }
    }
    return false;
  }
  // pull up
  h.desired = { vel: add(mul(dirFromYaw(h.yaw), 0.6), V(0, 0.55, 0)), face: undefined, mode: MODE.HOVER };
  return a.t - d.t1 > 26;
}

function beamTick(h, a) {
  const charge = 30, fire = 70;
  holdOrHover(h, 24, 14);
  const mouths = ["l", "c", "r"].map((s) => h.mouth(s));
  const mid = mul(add(add(mouths[0], mouths[1]), mouths[2]), 1 / 3);
  const conv = add(mid, mul(dirFromYaw(h.yaw), 5));
  if (a.t < charge) {
    for (const m of mouths) particle(h.dim, fxId(h, "charge"), m);
    if (a.t % 5 === 0) particle(h.dim, fxId(h, "spark"), conv);
    if (a.t > charge - 10) for (const m of mouths) beam(h.dim, fxId(h, "beamCore"), m, conv, 0.35);
    return false;
  }
  if (a.t === charge) {
    sound(h.dim, "vorthanax.beam", conv, 8, 0.6);
    sound(h.dim, "vorthanax.beam_loop", conv, 8, 1.0);
    const tp = h.targetPos();
    const side = rotY(norm(V(tp.x - h.pos.x, 0, tp.z - h.pos.z)), 90);
    a.data.from = add(tp, mul(side, 13 * a.data.side));
    a.data.to = add(tp, mul(side, -13 * a.data.side));
  }
  if ((a.t - charge) % 40 === 39) sound(h.dim, "vorthanax.beam_loop", conv, 8, 1.0);
  const k = clamp((a.t - charge) / fire, 0, 1);
  const goal = lerpV(a.data.from, a.data.to, k * k * (3 - 2 * k));
  const g = groundBelow(h.dim, add(goal, V(0, 12, 0)), 40);
  const end0 = V(goal.x, g ? g.y : goal.y, goal.z);
  const dir = norm(sub(end0, conv));
  const L = rayDist(h.dim, conv, dir, 80);
  const end = add(conv, mul(dir, L));
  // three mouth beams braid into one Ender Ray
  for (const m of mouths) { beam(h.dim, fxId(h, "beam"), m, conv, 0.9); beam(h.dim, fxId(h, "beamCore"), m, conv, 0.4); }
  beam(h.dim, fxId(h, "beam"), conv, end, 2.4);
  beam(h.dim, fxId(h, "beamCore"), conv, end, 1.1);
  particle(h.dim, fxId(h, "burstS"), end);
  if (a.t % 3 === 0) particle(h.dim, fxId(h, "spark"), end);
  if (a.t % 5 === 0) {
    for (const v of victims(h.dim, lerpV(conv, end, 0.5), L / 2 + 3)) {
      const c = centerOf(v);
      const ab = sub(end, conv);
      const tt = clamp(((c.x - conv.x) * ab.x + (c.y - conv.y) * ab.y + (c.z - conv.z) * ab.z) / (len(ab) ** 2 + 1e-6), 0, 1);
      if (dist(c, add(conv, mul(ab, tt))) < 2.8) hurt(h, v, 6, EntityDamageCause.magic, h.def.key === "pyrathrax" ? 4 : 0);
    }
  }
  if (a.t % 12 === 0) explode(h, h.dim, end, 1.8);
  if (a.t % 4 === 0) shake(h.dim, end, 24, 0.25, 0.3);
  return a.t >= charge + fire;
}

/** Ghidorah-class assault: each head lashes its own crackling rift-lightning beam that sweeps the
 *  ground, rips up sparks, and briefly lifts whatever it touches (gravity tear). */
function riftLightningTick(h, a) {
  const warm = 16, fire = h.phase >= 3 ? 96 : 80;
  holdOrGlide(h, 22, 12);
  const sides = ["l", "c", "r"];
  if (a.t === 0) {
    a.data.aims = {};
    a.data.tg = {};
    a.data.phase = { l: rand(0, 6), c: rand(0, 6), r: rand(0, 6) };
    sound(h.dim, "vorthanax.rift_charge", h.body, 7, 1.0);
  }
  if (a.t < warm) {
    for (const s of sides) particle(h.dim, fxId(h, "charge"), h.mouth(s));
    return false;
  }
  if (a.t === warm) h.setAction(ACT.RIFT_LIGHTNING);
  // choose a victim per head every second (spread across players)
  if ((a.t - warm) % 20 === 0) {
    const pool = victims(h.dim, h.body, 56).sort(() => Math.random() - 0.5);
    for (let i = 0; i < 3; i++) a.data.tg[sides[i]] = pool.length ? pool[i % pool.length] : h.target;
  }
  for (const s of sides) {
    const m = h.mouth(s);
    const tgt = a.data.tg[s];
    const base = tgt && valid(tgt) ? tgt.location : h.targetPos();
    const ph = a.data.phase[s] + a.t * 0.09;
    const want = add(base, V(Math.sin(ph) * 5, 0.2, Math.cos(ph * 1.3) * 5));
    a.data.aims[s] = a.data.aims[s] ? lerpV(a.data.aims[s], want, 0.16) : want;
    const dir = norm(sub(a.data.aims[s], m));
    const reach = rayDist(h.dim, m, dir, 64);
    const hit = add(m, mul(dir, reach));
    if (a.t % 2 === 0) zigzag(h.dim, fxId(h, "bolt"), m, hit, 1.3, 2.4, 1.0);
    if (a.t % 4 === (s === "c" ? 0 : s === "l" ? 1 : 2)) {
      particle(h.dim, fxId(h, "burstS"), hit);
      particle(h.dim, fxId(h, "spark"), hit);
    }
    if (a.t % 8 === 0) {
      for (const v of victims(h.dim, lerpV(m, hit, 0.5), reach / 2 + 2)) {
        const c = centerOf(v);
        const ab = sub(hit, m);
        const tt = clamp(((c.x - m.x) * ab.x + (c.y - m.y) * ab.y + (c.z - m.z) * ab.z) / (len(ab) ** 2 + 1e-6), 0, 1);
        if (dist(c, add(m, mul(ab, tt))) > 2.4) continue;
        hurt(h, v, 3.5, EntityDamageCause.lightning, h.def.key === "pyrathrax" ? 2 : 0);
        safe(() => v.addEffect("levitation", 12, { amplifier: 3, showParticles: false }));
      }
    }
    if (a.t % 16 === (s === "c" ? 8 : 0)) {
      sound(h.dim, "vorthanax.rift_zap", hit, 4, rand(0.85, 1.15));
      if (Math.random() < 0.5) explode(h, h.dim, hit, 1.4);
    }
  }
  if (a.t % 20 === 0) sound(h.dim, "vorthanax.rift_lightning", h.body, 7, 1.0);
  if (a.t % 6 === 0) shake(h.dim, h.body, 40, 0.2, 0.4);
  return a.t >= warm + fire;
}

/** sky call: rears up and screams; the sky splits and rains ruin */
function skyCallTick(h, a, opts) {
  holdOrGlide(h, 24, 16);
  if (a.t === 0) { h.setAction(ACT.SKY_CALL); roarSound(h, 0.85); }
  if (a.t === 14) {
    const top = add(h.targetPos(), V(0, 40, 0));
    particle(h.dim, `${NS}:${h.def.key === "pyrathrax" ? "ember_rift" : "rift"}`, top);
    sound(h.dim, "vorthanax.thunder", h.body, 7, 0.7);
    shake(h.dim, h.body, 70, 0.6, 1.4);
  }
  if (a.t === 22) opts.fire(h);
  return a.t > (opts.len ?? 70);
}

function eruptionTick(h, a) {
  holdOrHover(h, 20, 12);
  if (a.t === 0) { h.setAction(ACT.STOMP); }
  if (a.t === 16) {
    sound(h.dim, "vorthanax.quake", h.body, 8, 0.7);
    shake(h.dim, h.body, 70, 0.8, 1.4);
    const players = victims(h.dim, h.body, 60);
    let k = 0;
    for (const p of players.slice(0, 6)) {
      const n = h.phase >= 3 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const at = i === 0 ? p.location : add(p.location, V(rand(-7, 7), 0, rand(-7, 7)));
        hazards.push({ kind: "geyser", h, dim: h.dim, at, t: -(k++ * 4) });
      }
    }
  }
  return a.t > 50;
}

function holdOrGlide(h, d, ht) {
  if (h.grounded) h.desired = { vel: V(0, 0, 0), face: yawTo(h.pos, h.targetPos()), mode: MODE.GROUND };
  else { h.hoverAt(d, ht); h.desired.mode = MODE.GLIDE; }
}

function landingImpact(h) {
  const p = h.pos;
  sound(h.dim, "vorthanax.boom", p, 7, 0.5);
  shake(h.dim, p, 64, 1.0, 1.0);
  particle(h.dim, `${NS}:shockwave`, add(p, V(0, 0.3, 0)));
  particle(h.dim, `${NS}:dust_ring`, p);
  for (const v of victims(h.dim, p, 8)) { hurt(h, v, 10); knock(v, p, 2.0, 0.8); }
}

// ---------------------------------------------------------------- projectiles & hazards
function tickProjectiles() {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    setActing(p.h && valid(p.h.e) ? p.h.e : undefined);
    let dead = --p.life <= 0;
    if (!dead && p.homing && p.h.target && valid(p.h.target)) {
      const want = norm(sub(centerOf(p.h.target), p.pos));
      p.vel = mul(norm(add(norm(p.vel), mul(want, p.homing * 3))), len(p.vel));
    }
    for (let s = 0; s < 2 && !dead; s++) {
      p.pos = add(p.pos, mul(p.vel, 0.5));
      const b = safe(() => p.dim.getBlock(p.pos));
      if (b === undefined) { dead = true; break; }
      if (!b.isAir && !b.isLiquid) { dead = true; impactOrb(p); break; }
      const hits = victims(p.dim, p.pos, 2.4);
      if (hits.length) { dead = true; for (const v of hits) hurt(p.h, v, 7, EntityDamageCause.magic); impactOrb(p); break; }
    }
    if (!dead) {
      particle(p.dim, fxId(p.h, "orb"), p.pos);
      if (p.life % 2 === 0) particle(p.dim, fxId(p.h, "trail"), p.pos);
    } else projectiles.splice(i, 1);
  }
}
function impactOrb(p) {
  explode(p.h, p.dim, p.pos, p.h.phase >= 3 ? 2.6 : 2.2);
  sound(p.dim, "vorthanax.explode", p.pos, 4, 0.7);
}

function tickHazards() {
  for (let i = hazards.length - 1; i >= 0; i--) {
    const z = hazards[i];
    z.t++;
    let done = false;
    const h = z.h;
    setActing(h && valid(h.e) ? h.e : undefined);
    switch (z.kind) {
      case "acid": {
        if (z.t % 4 === 0) particle(z.dim, z.magma ? `${NS}:magma_pool` : `${NS}:acid_cloud`, add(z.at, V(rand(-2.5, 2.5), 0.3, rand(-2.5, 2.5))));
        if (z.t % 10 === 0) for (const v of victims(z.dim, z.at, 4)) if (Math.abs(v.location.y - z.at.y) < 3) hurt(h, v, 3, z.magma ? EntityDamageCause.fire : EntityDamageCause.magic, z.magma ? 3 : 0);
        done = z.t > z.life;
        break;
      }
      case "meteor": {
        if (z.t < 0) break;
        if (z.t === 1) {
          const g = groundBelow(z.dim, add(z.at, V(0, 30, 0)), 80);
          z.at = V(z.at.x, g ? g.y : z.at.y, z.at.z);
          z.from = add(z.at, V(rand(-18, 18), 46, rand(-18, 18)));
        }
        if (z.t < 30) {
          if (z.t % 6 === 1) particle(z.dim, fxId(h, "ring"), add(z.at, V(0, 0.15, 0)));
        } else {
          const k = (z.t - 30) / 12;
          const pos = lerpV(z.from, z.at, Math.min(1, k));
          particle(z.dim, fxId(h, "meteor"), pos);
          particle(z.dim, fxId(h, "trail"), pos);
          if (k >= 1) { explode(h, z.dim, z.at, h.phase >= 3 ? 3.0 : 2.6, 4); sound(z.dim, "vorthanax.explode", z.at, 5, 0.6); done = true; }
        }
        break;
      }
      case "bolt": {
        if (z.t < 0) break;
        if (z.t === 1) {
          const g = groundBelow(z.dim, add(z.at, V(0, 30, 0)), 80);
          z.at = V(z.at.x, g ? g.y : z.at.y, z.at.z);
        }
        if (z.t < 22) { if (z.t % 5 === 1) particle(z.dim, fxId(h, "ring"), add(z.at, V(0, 0.15, 0))); break; }
        // jagged bolt from the sky
        const top = add(z.at, V(rand(-3, 3), 36, rand(-3, 3)));
        zigzag(z.dim, fxId(h, "bolt"), top, z.at, 2.2, 3.0, 1.6);
        zigzag(z.dim, fxId(h, "bolt"), lerpV(top, z.at, 0.45), add(z.at, V(rand(-5, 5), rand(4, 9), rand(-5, 5))), 1.2, 2.2, 0.8);
        particle(z.dim, fxId(h, "burst"), z.at);
        sound(z.dim, "vorthanax.thunder", z.at, 4, 1.0);
        if (!z.fake) for (const v of victims(z.dim, z.at, 3.2)) { hurt(h, v, 9, EntityDamageCause.lightning, 2); knock(v, z.at, 0.8, 0.5); }
        done = true;
        break;
      }
      case "wave": {
        z.r += 1.1;
        if (z.t % 2 === 0) for (let k = 0; k < 14; k++) particle(z.dim, `${NS}:dust`, add(z.at, rotY(V(0, 0.2, z.r), (k / 14) * 360 + z.t * 7)));
        for (const v of victims(z.dim, z.at, z.r + 1)) {
          if (z.hitIds.has(v.id)) continue;
          const dd = hdist(v.location, z.at);
          if (dd < z.r - 2.2 || Math.abs(v.location.y - z.at.y) > 2.6) continue;
          z.hitIds.add(v.id);
          hurt(h, v, 11);
          knock(v, z.at, 1.2, 1.1);
        }
        done = z.r >= z.max;
        break;
      }
      case "geyser": {
        if (z.t < 0) break;
        if (z.t === 1) {
          const g = groundBelow(z.dim, add(z.at, V(0, 20, 0)), 60);
          z.at = V(z.at.x, g ? g.y : z.at.y, z.at.z);
        }
        if (z.t < 26) { if (z.t % 4 === 1) { particle(z.dim, fxId(h, "ring"), add(z.at, V(0, 0.15, 0))); particle(z.dim, `${NS}:hell_ember`, z.at); } break; }
        if (z.t === 26) {
          sound(z.dim, "vorthanax.explode", z.at, 4, 0.8);
          for (const v of victims(z.dim, z.at, 2.8)) { hurt(h, v, 8, EntityDamageCause.fire, 5); knock(v, z.at, 0.4, 1.4); }
        }
        if (z.t >= 26 && z.t < 46) {
          particle(z.dim, `${NS}:geyser`, z.at);
          if (z.t % 3 === 0) particle(z.dim, `${NS}:hell_burst`, add(z.at, V(0, rand(1, 8), 0)));
        }
        done = z.t >= 46;
        break;
      }
      case "hole": {
        if (z.t % 2 === 0) particle(z.dim, `${NS}:black_hole`, z.at);
        if (z.t % 3 === 0) particle(z.dim, `${NS}:vortex`, z.at);
        if (z.t === 1) sound(z.dim, "vorthanax.charge", z.at, 6, 0.45);
        if (z.t < 90) {
          for (const v of victims(z.dim, z.at, 24)) {
            const d = sub(z.at, v.location);
            const k = clamp(1 - len(d) / 24, 0.15, 1);
            if (v.typeId === "minecraft:player") safe(() => v.applyKnockback({ x: norm(d).x * 0.55 * k, z: norm(d).z * 0.55 * k }, 0.08));
            else safe(() => v.applyImpulse(mul(norm(d), 0.25 * k)));
          }
        } else {
          explode(h, z.dim, z.at, 3.2, 10);
          sound(z.dim, "vorthanax.boom", z.at, 8, 0.6);
          shake(z.dim, z.at, 40, 0.8, 1.0);
          done = true;
        }
        break;
      }
    }
    if (done || (!z.fake && z.kind !== "meteor" && !valid(h.e))) hazards.splice(i, 1);
  }
}

// ---------------------------------------------------------------- crystals
function spawnCrystals(h) {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    const r = rand(20, 28);
    const p = V(h.home.x + Math.cos(a) * r, h.home.y + 40, h.home.z + Math.sin(a) * r);
    const g = groundBelow(h.dim, p, 90);
    const at = V(p.x, g ? g.y : h.home.y, p.z);
    const c = safe(() => h.dim.spawnEntity(CRYSTAL, at));
    if (c) {
      safe(() => c.addTag(`vtxo:${h.id}`));
      particle(h.dim, fxId(h, "phase"), add(at, V(0, 2, 0)));
      sound(h.dim, "vorthanax.portal", at, 4, 1.2);
    }
  }
  for (const p of safe(() => h.dim.getPlayers({ location: h.pos, maxDistance: 128 })) ?? []) {
    safe(() => p.sendMessage("§d§oVoid Crystals rise from the ground... they are healing the Hydra! Destroy them!"));
  }
}

// ---------------------------------------------------------------- cinematics
function cinePlayers(dim, center, r = 80) {
  return (safe(() => dim.getPlayers({ location: center, maxDistance: r })) ?? []).filter((p) => valid(p));
}
function lockPlayer(p, owner) {
  cinematics.set(p.id, owner);
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false));
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, false));
  safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Hide));
}
function releasePlayer(p, fade = true) {
  cinematics.delete(p.id);
  if (fade) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.25, holdTime: 0.15, fadeOutTime: 0.6 }, fadeColor: { red: 0, green: 0, blue: 0 } }));
  system.runTimeout(() => {
    if (!valid(p)) return;
    safe(() => p.camera.clear());
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true));
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, true));
    safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Reset));
  }, fade ? 6 : 0);
}
function cam(players, pos, look, ease = 0, type = EasingType.InOutSine) {
  for (const p of players) {
    if (!valid(p) || !cinematics.has(p.id)) continue;
    const opts = { location: pos, facingLocation: look };
    if (ease > 0) opts.easeOptions = { easeTime: ease, easeType: type };
    safe(() => p.camera.setCamera("minecraft:free", opts));
  }
}

/** The ritual (egg) - runs before the hydra exists */
export function startRitual(player, at, type = HYDRA) {
  const dim = player.dimension;
  const def = BOSSES[type] ?? BOSSES[HYDRA];
  const fire = def.key === "pyrathrax";
  const F = norm(V(player.location.x - at.x, 0, player.location.z - at.z));
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const players = cinePlayers(dim, at, 80);
  const owner = `ritual:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  const R = rotY(fwd, 90);
  let t = 0;
  const L = at;
  sound(dim, "vorthanax.portal", L, 6, 0.6);
  sound(dim, "vorthanax.heartbeat", L, 6, 0.6);
  const id = system.runInterval(() => {
    t++;
    try {
      // skip by sneaking
      for (const p of players) if (valid(p) && cinematics.has(p.id) && p.isSneaking && t > 20) releasePlayer(p);
      if (t === 1) {
        const eye = add(player.location, V(0, 1.6, 0));
        cam(players, eye, add(L, V(0, 6, 0)), 0);
        cam(players, add(add(L, mul(fwd, 16)), V(0, 2.5, 0)), add(L, V(0, 9, 0)), 2.2);
      }
      if (t % 2 === 0) particle(dim, `${NS}:${fire ? "ember_vortex" : "vortex"}`, add(L, V(0, 1.2, 0)));
      if (t % 4 === 0) particle(dim, `${NS}:summon_pillar`, L);
      if (t % 20 === 0) { sound(dim, "vorthanax.heartbeat", L, 6, 0.5 + t / 200); shake(dim, L, 60, 0.15 + t / 400, 1.0); }
      if (t === 40) {
        for (let i = 0; i < 3; i++) hazards.push({ kind: "bolt", h: { e: undefined, phase: 1, target: undefined }, dim, at: add(L, rotY(V(0, 0, 9), i * 120)), t: 10 - i * 4, fake: true });
      }
      if (t === 58) {
        cam(players, add(add(add(L, mul(fwd, 34)), mul(R, 16)), V(0, 5, 0)), add(L, V(0, 34, 0)), 1.6);
      }
      if (t === 64) {
        particle(dim, `${NS}:${fire ? "ember_rift" : "rift"}`, add(L, V(0, 44, 0)));
        sound(dim, "vorthanax.thunder", L, 8, 0.6);
        sound(dim, "vorthanax.spawn", L, 8, 0.7);
        for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.05, holdTime: 0.1, fadeOutTime: 0.5 }, fadeColor: fire ? { red: 1, green: 0.5, blue: 0.15 } : { red: 0.85, green: 0.6, blue: 1 } }));
      }
      if (t === 70) {
        const yaw = yawTo(L, add(L, fwd));
        const e = safe(() => dim.spawnEntity(type, add(L, V(0, 40, 0))));
        if (e) {
          safe(() => e.addTag("vtx_ritual"));
          safe(() => e.setRotation({ x: 0, y: yaw }));
          const h = adopt(e);
          if (h) beginIntro(h, L, fwd, players, owner, 0);
        } else {
          for (const p of players) releasePlayer(p);
        }
        system.clearRun(id);
      }
    } catch (err) {
      system.clearRun(id);
      for (const p of players) if (valid(p)) releasePlayer(p);
    }
  }, 1);
}

function beginIntro(h, L, fwd, players, owner, skip = 0) {
  h.state = "intro";
  h.intro = { L, fwd, R: rotY(fwd, 90), players, owner, t: skip };
  h.setPhase(0);
  h.setMode(MODE.DIVE);
  h.setAction(ACT.NONE);
  h.home = L;
  safe(() => h.e.setDynamicProperty("vtx:home", L));
  safe(() => h.e.triggerEvent(`${NS}:make_invulnerable`));
  h.yaw = yawTo(L, add(L, fwd));
  h.vel = V(0, -0.2, 0);
}

function tickIntro(h) {
  const I = h.intro;
  const t = ++I.t;
  const { L, fwd, R, players } = I;
  const dim = h.dim;
  for (const p of players) if (valid(p) && cinematics.has(p.id) && p.isSneaking && t > 10) releasePlayer(p);
  const face = yawTo(L, add(L, fwd));
  const g = groundBelow(dim, add(h.pos, V(0, 2, 0)), 60);
  const gy = g ? g.y : L.y;
  h.yaw = face;
  // descent
  if (t < 40) h.desired = { vel: V(0, -0.65, 0), face, mode: MODE.DIVE };
  else if (t < 95) {
    if (t === 40) {
      h.setMode(MODE.HOVER);
      roarSound(h, 1.1);
      particle(dim, `${NS}:phase_burst`, h.body);
      shake(dim, L, 80, 0.4, 1.0);
    }
    const above = h.pos.y - gy;
    h.desired = { vel: V(0, -clamp(above * 0.05, 0.08, 0.45), 0), face, mode: MODE.HOVER };
    if (above < 1.5 && t > 60) I.t = 94;
  } else if (t === 95) {
    h.setMode(MODE.GROUND);
    h.setAction(ACT.STOMP);
    h.grounded = true;
    landingImpact(h);
    h.desired = { vel: V(0, -0.3, 0), face, mode: MODE.GROUND };
  } else {
    h.desired = { vel: V(0, clamp((gy - h.pos.y) * 0.5, -0.5, 0.3), 0), face, mode: MODE.GROUND };
  }
  if (t === 1) cam(players, add(add(add(L, mul(fwd, 36)), mul(R, 14)), V(0, 4, 0)), add(L, V(0, 30, 0)), 0.01);
  if (t === 8) cam(players, add(add(add(L, mul(fwd, 32)), mul(R, 12)), V(0, 3, 0)), add(L, V(0, 12, 0)), 4.0);
  if (t === 96) cam(players, add(add(add(L, mul(fwd, 24)), mul(R, -10)), V(0, 2.5, 0)), add(L, V(0, 7, 0)), 0.7, EasingType.OutQuad);
  if (t === 112) h.setAction(ACT.ROAR);
  // close-ups on each head as it roars (order of the roar animation: left, right, centre)
  const close = (side, at) => {
    if (t !== at) return;
    const m = h.mouth(side);
    const sideSign = side === "l" ? 1 : side === "r" ? -1 : 0;
    const right = rotY(dirFromYaw(h.yaw), 90);
    const camPos = add(add(m, mul(dirFromYaw(h.yaw), 7.5)), add(mul(right, -sideSign * 4.5), V(0, 1.2, 0)));
    cam(players, camPos, m, 0);
    cam(players, add(camPos, add(mul(dirFromYaw(h.yaw), 1.6), V(0, -0.4, 0))), m, 0.6, EasingType.OutCubic);
    sound(dim, side === "c" ? "vorthanax.roar.deep" : side === "l" ? "vorthanax.roar.low" : "vorthanax.roar.beast", m, 8, side === "c" ? 0.9 : 1.0);
    sound(dim, side === "c" ? "vorthanax.roar_alpha" : side === "l" ? "vorthanax.roar_void" : "vorthanax.roar_hell", m, 10, 1.0);
    shake(dim, m, 40, 0.35, 0.8);
  };
  close("l", 115);
  close("r", 123);
  close("c", 131);
  if (t === 150) {
    h.setAction(ACT.NONE);
    cam(players, add(add(L, mul(fwd, 30)), V(0, 1.5, 0)), add(L, V(0, 11, 0)), 0.01);
  }
  if (t === 153) {
    h.setAction(ACT.PHASE_ROAR);
    cam(players, add(add(add(L, mul(fwd, 22)), mul(R, 22)), V(0, 9, 0)), add(L, V(0, 10, 0)), 4.0);
    roarSound(h, 0.9);
    shake(dim, L, 80, 0.7, 2.5);
  }
  if (t === 168) {
    particle(dim, fxId(h, "phase"), h.body);
    for (const p of cinePlayers(dim, L, 120)) safe(() => p.onScreenDisplay.setTitle(h.def.title, { subtitle: h.def.subtitle, fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }));
    bossBars.reveal(h);
    sound(dim, "vorthanax.spawn", L, 8, 0.6);
  }
  if (t >= 236) {
    for (const p of players) if (valid(p) && cinematics.get(p.id) === I.owner) releasePlayer(p);
    h.intro = undefined;
    h.state = "fight";
    h.setPhase(1);
    h.setAction(ACT.NONE);
    h.grounded = true;
    h.groundTime = 60;
    h.nextAttack = 30;
    safe(() => h.e.setDynamicProperty("vtx:init", true));
    safe(() => h.e.triggerEvent(`${NS}:make_vulnerable`));
  }
}

// ---------------------------------------------------------------- death
function onHydraDeath(dead, killer) {
  const h = hydras.get(dead.id);
  const def = h ? h.def : (BOSSES[dead.typeId] ?? BOSSES[HYDRA]);
  const dim = safe(() => dead.dimension) ?? world.getDimension("minecraft:overworld");
  const loc = safe(() => dead.location);
  const yaw = h ? h.yaw : safe(() => dead.getRotation().y) ?? 0;
  if (h) { h.state = "dead"; h.removeParts(); hydras.delete(dead.id); }
  bossBars.drop(dead.id);
  if (!loc) return;
  for (const c of safe(() => dim.getEntities({ type: CRYSTAL, location: loc, maxDistance: 160 })) ?? []) {
    particle(dim, `${NS}:void_burst`, c.location);
    safe(() => c.remove());
  }
  for (let i = projectiles.length - 1; i >= 0; i--) if (projectiles[i].h === h) projectiles.splice(i, 1);
  for (let i = hazards.length - 1; i >= 0; i--) if (hazards[i].h === h) hazards.splice(i, 1);
  const corpse = safe(() => dim.spawnEntity(CORPSE, loc));
  if (!corpse) { dropLoot(dim, loc, def); return; }
  safe(() => corpse.setProperty(`${NS}:variant`, def.variant));
  safe(() => corpse.addTag(`vtxk:${def.key}`));
  safe(() => corpse.setRotation({ x: 0, y: yaw }));
  runDeath(corpse, dim, yaw, 0, def);
}

function corpseDef(c) {
  const tag = (safe(() => c.getTags()) ?? []).find((t) => t.startsWith("vtxk:"));
  const key = tag ? tag.slice(5) : "vorthanax";
  return Object.values(BOSSES).find((d) => d.key === key) ?? BOSSES[HYDRA];
}

/** 10 s: agony, the heads fail one by one, a sweeping orbit, then the core detonates */
function runDeath(corpse, dim, yaw, startT, def) {
  activeDeaths.add(corpse.id);
  const players = cinePlayers(dim, corpse.location, 80);
  const owner = `death:${corpse.id}`;
  for (const p of players) lockPlayer(p, owner);
  let t = startT;
  let vy = 0;
  const fire = def.key === "pyrathrax";
  const id = system.runInterval(() => {
    t++;
    try {
      if (!valid(corpse)) { system.clearRun(id); for (const p of players) if (valid(p)) releasePlayer(p); return; }
      const c = corpse.location;
      for (const p of players) if (valid(p) && cinematics.has(p.id) && p.isSneaking && t > 10) releasePlayer(p);
      const g = groundBelow(dim, add(c, V(0, 1, 0)), 320);
      if (g && c.y > g.y + 0.05) {
        vy = Math.min(vy + 0.06, 1.4);
        safe(() => corpse.teleport(V(c.x, Math.max(g.y, c.y - vy), c.z), { rotation: { x: 0, y: yaw } }));
      }
      const body = add(c, V(0, 5 * def.partScale, 0));
      const fwd = dirFromYaw(yaw);
      // camera: a slow orbit around the dying titan, then a push-in on the final blast
      const orbit = (deg, r, hgt) => add(add(c, rotY(mul(fwd, r), deg)), V(0, hgt, 0));
      if (t === 1) {
        cam(players, orbit(-35, 30, 8), body, 0.01);
        cam(players, orbit(10, 28, 10), body, 2.0, EasingType.Linear);
        sound(dim, "vorthanax.death_wail", body, 10, 1.0);
        sound(dim, "vorthanax.death", body, 10, 0.7);
        roarSound({ dim, body }, 0.6);
      }
      if (t === 40) cam(players, orbit(60, 26, 12), body, 2.0, EasingType.Linear);
      if (t === 80) cam(players, orbit(110, 25, 9), body, 2.0, EasingType.Linear);
      if (t === 120) cam(players, orbit(150, 22, 6), body, 1.8, EasingType.InOutSine);
      if (t === 156) cam(players, orbit(160, 15, 4), body, 0.6, EasingType.OutCubic);
      if (t > 20 && t < 160 && t % 3 === 0) {
        particle(dim, `${NS}:${fire ? "ember_death_ray" : "death_ray"}`, add(body, V(rand(-5, 5), rand(-2, 4), rand(-5, 5))));
      }
      if (t > 30 && t < 160 && t % 9 === 0) {
        zigzag(dim, `${NS}:${fire ? "lightning_ember" : "lightning_void"}`, add(body, V(rand(-3, 3), rand(0, 3), rand(-3, 3))),
          add(c, V(rand(-14, 14), rand(-1, 2), rand(-14, 14))), 1.6, 2.4, 0.8);
      }
      if (t % 12 === 0 && t < 160) { shake(dim, c, 60, 0.3, 0.6); sound(dim, "vorthanax.explode", body, 3, 0.5 + t / 260); }
      if (t === 164) {
        particle(dim, `${NS}:${fire ? "ember_phase_burst" : "phase_burst"}`, body);
        particle(dim, `${NS}:${fire ? "ember_rift" : "rift"}`, add(body, V(0, 4, 0)));
        particle(dim, "minecraft:huge_explosion_emitter", body);
        sound(dim, "vorthanax.death_blast", body, 10, 1.0);
        sound(dim, "vorthanax.boom", body, 10, 0.5);
        shake(dim, c, 90, 1.0, 1.8);
        const col = fire ? { red: 1, green: 0.55, blue: 0.2 } : { red: 0.9, green: 0.7, blue: 1 };
        for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.3, fadeOutTime: 1.2 }, fadeColor: col }));
      }
      if (t === 168) {
        dropLoot(dim, c, def);
        safe(() => corpse.remove());
        titleAll(dim, c, 128, def.fallen[0], def.fallen[1], 80);
      }
      if (t >= 186) {
        for (const p of players) if (valid(p) && cinematics.get(p.id) === owner) releasePlayer(p);
        system.clearRun(id);
      }
    } catch (err) {
      system.clearRun(id);
      for (const p of players) if (valid(p)) releasePlayer(p);
    }
  }, 1);
}

/** loot: scales, hearts, the egg on its pedestal (like the Ender Dragon's) and a fountain of XP */
function dropLoot(dim, at, def) {
  def = def ?? BOSSES[HYDRA];
  // nothing but void below (a sky realm)? bring the spoils to the nearest fighter instead of losing them
  if (!groundBelow(dim, add(at, V(0, 3, 0)), 320)) {
    const near = cinePlayers(dim, at, 160).sort((a, b) => dist(a.location, at) - dist(b.location, at))[0];
    if (near) at = near.location;
  }
  const loc = add(at, V(0, 2, 0));
  const fire = def.key === "pyrathrax";
  const drops = fire
    ? [new ItemStack(`${NS}:ember_scale`, randInt(28, 36)), new ItemStack(`${NS}:ember_heart`, randInt(1, 2)),
      new ItemStack(`${NS}:ember_crystal`, randInt(10, 16))]
    : [new ItemStack(SCALE_ITEM, randInt(28, 36)), new ItemStack(`${NS}:void_heart`, randInt(1, 2)),
      new ItemStack(`${NS}:rift_shard`, randInt(8, 14))];
  for (const it of drops) safe(() => dim.spawnItem(it, add(loc, V(rand(-1, 1), 0, rand(-1, 1)))));
  // the egg: placed on the ground like the dragon egg (falls back to an item)
  const g = groundBelow(dim, add(at, V(0, 3, 0)), 64);
  const eggId = fire ? `${NS}:cinder_egg` : `${NS}:hydra_egg`;
  let placed = false;
  if (g) {
    const spot = V(Math.floor(at.x), g.y, Math.floor(at.z));
    placed = !!safe(() => {
      const b = dim.getBlock(spot);
      if (!b || !b.isAir) return false;
      b.setType(eggId);
      return true;
    });
    if (placed) {
      for (let i = 0; i < 6; i++) particle(dim, `${NS}:summon_pillar`, add(spot, V(0.5, 0, 0.5)));
      sound(dim, "vorthanax.egg_hatch", spot, 4, 0.6);
    }
  }
  if (!placed) safe(() => dim.spawnItem(new ItemStack(eggId, 1), loc));
  // 5x the Ender Dragon (12,000 XP) = 60,000 (90,000 for Pyrathrax), sprayed out over three seconds
  const total = def.xp;
  const orbs = 60;
  let given = 0, n = 0;
  const id = system.runInterval(() => {
    try {
      for (let k = 0; k < 2 && n < orbs; k++, n++) {
        const amt = Math.min(12000, Math.round(total / orbs));
        given += amt;
        safe(() => dim.spawnXp(add(loc, V(rand(-4, 4), rand(0, 3), rand(-4, 4))), amt));
        if (n % 4 === 0) particle(dim, `${NS}:xp_fountain`, loc);
      }
      if (n >= orbs) system.clearRun(id);
    } catch (_) { system.clearRun(id); }
  }, 1);
  for (const p of cinePlayers(dim, at, 80)) {
    safe(() => p.sendMessage(fire
      ? "§6§oA Cinder Egg smoulders where the hydra fell... keep it near you and it will hatch."
      : "§d§oA Hydra Egg rests where the hydra fell... stay close to it and it will hatch into your own Vorthanax."));
  }
}

// ---------------------------------------------------------------- adoption / discovery
function adopt(e) {
  if (!valid(e)) return undefined;
  let h = hydras.get(e.id);
  if (h) return h;
  h = new Hydra(e);
  hydras.set(e.id, h);
  // the boss bar reads the entity name: give it a real one (fixes the old "Unknown" bar), hide the floating tag
  bossBars.track(h);
  const init = safe(() => e.getDynamicProperty("vtx:init"));
  if (init) {
    if (h.phase < 1) h.setPhase(1);
    safe(() => e.triggerEvent(`${NS}:make_vulnerable`));
    h.setAction(ACT.NONE);
    h.setMode(MODE.HOVER);
  }
  return h;
}

function scan() {
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const type of HYDRA_TYPES) {
      for (const e of safe(() => dim.getEntities({ type })) ?? []) {
        if (hydras.has(e.id)) continue;
        const h = adopt(e);
        if (h && !safe(() => e.getDynamicProperty("vtx:init")) && h.state !== "intro") introForExisting(h);
      }
    }
    // orphaned / duplicate hitboxes
    for (const p of safe(() => dim.getEntities({ type: PART })) ?? []) {
      const tags = safe(() => p.getTags()) ?? [];
      const tag = tags.find((t) => t.startsWith("vtxo:"));
      const nm = tags.find((t) => t.startsWith("vtxn:"));
      const owner = tag ? hydras.get(tag.slice(5)) : undefined;
      if (!owner || !nm || owner.state === "dead") { safe(() => p.remove()); continue; }
      const name = nm.slice(5);
      const cur = owner.parts.get(name);
      if (!valid(cur)) owner.parts.set(name, p);
      else if (cur.id !== p.id) safe(() => p.remove());
    }
    // crystals whose hydra is gone
    for (const c of safe(() => dim.getEntities({ type: CRYSTAL })) ?? []) {
      const tag = (safe(() => c.getTags()) ?? []).find((t) => t.startsWith("vtxo:"));
      if (tag && !hydras.has(tag.slice(5)) && system.currentTick > 200) safe(() => c.remove());
    }
    // corpses left over from an interrupted death scene
    for (const c of safe(() => dim.getEntities({ type: CORPSE })) ?? []) {
      if (safe(() => c.hasTag("vtxk:pyrathrax"))) continue;   // an old Cinder Hydra corpse: pyrathrax.js settles it
      if (!activeDeaths.has(c.id)) runDeath(c, dim, safe(() => c.getRotation().y) ?? 0, 140, corpseDef(c));
    }
  }
}

/** spawn egg / summon command: still give the full entrance */
function introForExisting(h) {
  const e = h.e;
  const dim = e.dimension;
  const g = groundBelow(dim, add(e.location, V(0, 2, 0)), 80);
  const L = V(e.location.x, g ? g.y : e.location.y, e.location.z);
  const players = cinePlayers(dim, L, 80);
  const near = players.sort((a, b) => dist(a.location, L) - dist(b.location, L))[0];
  const fwd = near ? norm(V(near.location.x - L.x, 0, near.location.z - L.z)) : V(0, 0, 1);
  const owner = `intro:${e.id}`;
  for (const p of players) lockPlayer(p, owner);
  safe(() => e.teleport(add(L, V(0, 40, 0)), { rotation: { x: 0, y: yawTo(L, add(L, fwd)) } }));
  particle(dim, h.def.key === "pyrathrax" ? `${NS}:ember_rift` : `${NS}:rift`, add(L, V(0, 44, 0)));
  sound(dim, "vorthanax.spawn", L, 8, 0.7);
  beginIntro(h, L, len(fwd) > 0.1 ? fwd : V(0, 0, 1), players, owner, 0);
}

// ---------------------------------------------------------------- summoning item
const useCooldown = new Map();
function trySummon(player, at) {
  const now = system.currentTick;
  if ((useCooldown.get(player.id) ?? -999) > now - 40) return;
  useCooldown.set(player.id, now);
  const dim = player.dimension;
  if (safe(() => world.getDifficulty()) === Difficulty.Peaceful) {
    player.sendMessage("§cThe Abyssal Egg stays silent... (switch off Peaceful difficulty)");
    return;
  }
  // in the Ember Abyss the egg is answered by Pyrathrax, at the Caldera altar (pyrathrax.js)
  if (dim.id === ABYSS) { summonPyrathrax(player, at); return; }
  const g = groundBelow(dim, add(at, V(0, 2, 0)), 20);
  const L = V(Math.floor(at.x) + 0.5, g ? g.y : at.y, Math.floor(at.z) + 0.5);
  if (rayDist(dim, add(L, V(0, 2, 0)), V(0, 1, 0), 48) < 46) {
    player.sendMessage("§dThe Hydra needs §lopen sky§r§d to descend. Use the egg outside with nothing above you.");
    return;
  }
  const type = HYDRA;
  if (!rivalryOn() && bossNear(dim, L, 200)) {   // (Kaiju Rivalry lifts the one-boss rule)
    player.sendMessage("§dA hydra already hunts nearby. Defeat it first.");
    return;
  }
  if (!rivalryOn() && safe(() => titanNear(dim, L, 200))) {
    player.sendMessage("§6Gorgauth's tremors drown out the egg. Defeat the colossus first.");
    return;
  }
  if (!consumeHeld(player, EGG)) return;
  world.sendMessage("§5§o...the sky above " + player.name + " begins to tear open...");
  startRitual(player, L, type);
}

// ---------------------------------------------------------------- events
world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== EGG) return;
  const p = ev.source;
  const hit = safe(() => p.getBlockFromViewDirection({ maxDistance: 8 }));
  const at = hit ? add(hit.block.location, V(0.5, 1, 0.5)) : p.location;
  system.run(() => trySummon(p, at));
});
world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
  if (ev.itemStack?.typeId !== EGG) return;
  const b = ev.block.location;
  system.run(() => trySummon(ev.player, V(b.x + 0.5, b.y + 1, b.z + 0.5)));
});

world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e) || !isHydra(e)) return;
  system.runTimeout(() => {
    if (!valid(e) || hydras.has(e.id)) return;
    const h = adopt(e);
    if (h && !safe(() => e.hasTag("vtx_ritual")) && !safe(() => e.getDynamicProperty("vtx:init"))) introForExisting(h);
  }, 2);
});

world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (!valid(e)) return;
  if (e.typeId === PART) {
    safe(() => e.getComponent("minecraft:health")?.resetToMaxValue());
    const tag = (safe(() => e.getTags()) ?? []).find((t) => t.startsWith("vtxo:"));
    const h = tag ? hydras.get(tag.slice(5)) : undefined;
    if (!h || h.state !== "fight" || !valid(h.e)) return;
    const nm = (safe(() => e.getTags()) ?? []).find((t) => t.startsWith("vtxn:"));
    const def = h.partDefs.find((p) => `vtxn:${p.name}` === nm);
    const mult = def ? def.mult : 1;
    const src = ev.damageSource;
    if (src.damagingEntity && valid(src.damagingEntity) && isHydra(src.damagingEntity)) return;
    const opts = src.damagingEntity && valid(src.damagingEntity)
      ? { cause: src.cause, damagingEntity: src.damagingEntity }
      : { cause: src.cause };
    safe(() => h.e.applyDamage(ev.damage * mult, opts));
    if (def && def.head) particle(h.dim, fxId(h, "flash"), centerOf(e));
    return;
  }
  if (isHydra(e)) {
    const h = hydras.get(e.id);
    const src = ev.damageSource.damagingEntity;
    if (!h || !src || !valid(src)) return;
    h.aggro.set(src.id, (h.aggro.get(src.id) ?? 0) + ev.damage);
    if (src.typeId !== "minecraft:player") {
      // kaiju-grade hide: shrugs off half of what other monsters deal
      const hc = safe(() => e.getComponent("minecraft:health"));
      if (hc) safe(() => hc.setCurrentValue(Math.min(h.def.maxHp, hc.currentValue + ev.damage * 0.5)));
      if (!h.target || h.target.typeId === "minecraft:player" && dist(h.target.location, h.pos) > 40) h.target = src;
    }
  }
}, { entityTypes: [PART, ...HYDRA_TYPES] });

world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  if (isHydra(e)) onHydraDeath(e, ev.damageSource.damagingEntity);
  else if (e.typeId === CRYSTAL) {
    const loc = safe(() => e.location);
    if (loc) {
      particle(e.dimension, `${NS}:void_burst`, add(loc, V(0, 2, 0)));
      sound(e.dimension, "vorthanax.crystal_break", loc, 4, 0.9);
    }
  }
}, { entityTypes: [...HYDRA_TYPES, CRYSTAL] });

world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  if (!ev.initialSpawn) return;
  // never leave anybody stuck in a cutscene after a crash / rejoin
  system.runTimeout(() => {
    if (!valid(p)) return;
    safe(() => p.camera.clear());
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true));
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, true));
    safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Reset));
  }, 20);
});

// ---------------------------------------------------------------- shared with other modules
/** is a living (not dying) boss within r blocks? */
export function bossNear(dim, loc, r) {
  for (const h of hydras.values()) {
    if (valid(h.e) && h.state !== "dead" && h.dim.id === dim.id && dist(h.pos, loc) < r) return h;
  }
  return undefined;
}
export function inCinematic(p) { return cinematics.has(p.id); }

// ---------------------------------------------------------------- main loop
function mainTick() {
  for (const [id, h] of hydras) {
    if (!valid(h.e)) {
      h.removeParts();
      hydras.delete(id);
      continue;
    }
    setActing(h.e);
    try { h.tick(); } catch (err) {
      if (system.currentTick % 200 === 0) console.warn(`[Vorthanax] tick error: ${err}`);
    }
    setActing(undefined);
  }
  try { tickProjectiles(); } catch (_) { projectiles.length = 0; }
  try { tickHazards(); } catch (_) { hazards.length = 0; }
  setActing(undefined);
}
// the hydras in the boss registry: with Kaiju Rivalry on they hunt (and are hunted by) the other bosses
registerBosses(() => [...hydras.values()].filter((h) => h.state === "fight" && valid(h.e)).map((h) => ({
  e: h.e, name: h.def.short,
  points: () => [h.body, ...[...h.parts.values()].filter(valid).map((p) => p.location)],
  onRivalHit: (attacker, dmg) => {
    h.aggro.set(attacker.id, (h.aggro.get(attacker.id) ?? 0) + dmg * 2);
    if (!h.target || h.target.typeId === "minecraft:player" && dist(h.target.location, h.pos) > 40) h.target = attacker;
  },
})));

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(mainTick, 1);
  system.runInterval(() => { try { scan(); } catch (_) { } }, 40);
  system.runInterval(() => { try { bossBars.tick(hydras); } catch (_) { } }, 5);
  system.runTimeout(() => { try { scan(); } catch (_) { } }, 5);
});
