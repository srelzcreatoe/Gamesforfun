// Plays the add-on's real particle files (packs/RP/particles) with the open-source Wintersky engine,
// the way the scripts play them: every effect together with its companion layers (src/fx.ts).
import * as THREE from 'three';
import Wintersky from 'wintersky';
import { LAYERS, GROUND_LAYERS } from '../../src/fx.ts';

const RP = '/packs/RP/';
const files = new Map();

async function config(id) {
  if (!files.has(id)) files.set(id, fetch(`${RP}particles/${id.split(':')[1]}.json`).then((r) => (r.ok ? r.json() : null)));
  return files.get(id);
}

export class Fx {
  constructor(scene) {
    this.ws = new Wintersky.Scene({ fetchTexture: (c) => `${RP}${c.particle_texture_path}.png`, loop_mode: 'once' });
    scene.add(this.ws.space);
    this.live = [];
    this.at = 0;
    this.plays = [];   // everything played so far, to be able to go back in time
  }

  /** Load the files up front, so playing them later is instant. */
  async preload(ids) {
    for (const id of ids) for (const l of [id, ...(LAYERS[id] ?? [])]) if (!await config(l)) console.error('no particle file for ' + l);
    this.data = new Map();
    for (const [id, p] of files) {
      const json = await p;
      if (json) this.data.set(id, new Wintersky.Config(this.ws, json));
    }
    // the textures load on their own: wait for the real one, not the placeholder
    const t0 = Date.now();
    while (Date.now() - t0 < 5000 && [...this.data.values()].some((c) => c.texture.image.width < 256)) await new Promise((r) => setTimeout(r, 30));
  }

  /** Play an effect at time `when` (default: now). */
  play(id, pos, opts = {}, when = this.at) {
    this.plays.push({ id, pos: pos.clone(), opts, when, done: false });
  }

  spawn(id, pos, { ground = true, vars = {} } = {}) {
    for (const l of [id, ...(LAYERS[id] ?? [])]) {
      if (!ground && GROUND_LAYERS.has(l)) continue;
      const json = this.data.get(l);
      if (!json) continue;
      const em = new Wintersky.Emitter(this.ws, json, { loop_mode: 'once', parent_mode: 'world', ground_collision: true });
      const old = em.Molang.variableHandler;
      em.Molang.variableHandler = (k, p) => { const n = k.replace(/^(variable|v)\./, ''); return n in vars ? vars[n] : old(k, p); };
      em.local_space.position.copy(pos);
      em.global_space.position.set(0, 0, 0);
      this.ws.space.add(em.local_space, em.global_space);
      em.start();
      this.live.push({ em, born: this.at });
    }
  }

  /** Advance to time t (seconds), 30 ticks a second. */
  update(t, camera) {
    if (t < this.at - 0.05) {
      for (const l of this.live) l.em.delete();
      this.live = [];
      this.at = 0;
      for (const p of this.plays) p.done = false;
    }
    const due = () => {
      for (const p of this.plays) if (!p.done && p.when <= this.at + 1e-6) { p.done = true; this.spawn(p.id, p.pos, p.opts); }
    };
    due();
    while (this.at < t - 1e-6) {
      this.at += 1 / 30;
      due();
      for (const l of this.live) if (!l.dead) { try { l.em.tick(false); } catch (e) { l.dead = true; console.error(String(e)); } }
      this.live = this.live.filter((l) => {
        if (this.at - l.born < 7 && !l.dead) return true;
        l.em.delete();
        return false;
      });
    }
    camera.updateMatrixWorld();
    this.ws.updateFacingRotation(camera);
  }
}
void THREE;
