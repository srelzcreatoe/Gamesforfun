// Shared setup for the headless runs: copies the built behavior-pack scripts next to the
// API mock, instruments them (swallowed errors, tick errors, attack starts), loads them and
// hands back the mock world plus small helpers. Build the pack first:
//   cd ../build && python3 gen_pack.py
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'out', 'Vorthanax_BP', 'scripts');
const DST = path.join(here, 'bp');

export async function setup() {
  fs.rmSync(DST, { recursive: true, force: true });
  fs.mkdirSync(DST);
  for (const f of fs.readdirSync(SRC)) fs.copyFileSync(path.join(SRC, f), path.join(DST, f));
  const patch = (f, a, b) => {
    const p = path.join(DST, f);
    const s = fs.readFileSync(p, 'utf8');
    if (!s.includes(a)) throw new Error(`patch target missing in ${f}: ${a.slice(0, 50)}`);
    fs.writeFileSync(p, s.replace(a, b));
  };
  patch('lib.js', 'try { return fn(); } catch (e) { return undefined; }', 'try { return fn(); } catch (e) { globalThis.__SAFE_ERR(e); return undefined; }');
  patch('main.js', '    try { h.tick(); } catch (err) {', '    try { h.tick(); } catch (err) { globalThis.__TICK_ERR(err);');
  if (fs.existsSync(path.join(DST, 'kaiju_core.js'))) {
    patch('kaiju_core.js', 'try { K.tick(); } catch (err) {', 'try { K.tick(); } catch (err) { globalThis.__TICK_ERR(err);');
    patch('kaiju_core.js', '    A.start?.(this, this.attack);', '    globalThis.__ATK(kind, this.phase, !this.swimming, this.D.name); A.start?.(this, this.attack);');
    patch('kaiju_core.js', 'try { done = !!h.tick(h); } catch (_) { done = true; }', 'try { done = !!h.tick(h); } catch (_) { globalThis.__TICK_ERR(_); done = true; }');
  }
  patch('main.js', '        def.start(this, this.attack);', '        globalThis.__ATK(name, this.phase, this.grounded, this.def.key); def.start(this, this.attack);');
  if (fs.existsSync(path.join(DST, 'gear.js'))) {
    patch('gear.js', 'system.runInterval(() => { try { gearTick(); } catch (_) { } }, 1);', 'system.runInterval(() => { try { gearTick(); } catch (_) { globalThis.__TICK_ERR(_); } }, 1);');
    patch('gear.js', 'try { flyTick(p, f); } catch (_) { fliers.delete(id); }', 'try { flyTick(p, f); } catch (_) { globalThis.__TICK_ERR(_); fliers.delete(id); }');
  }
  const hp = path.join(here, '..', 'out', 'sim_heights.json');
  globalThis.__HEIGHTS = fs.existsSync(hp) ? JSON.parse(fs.readFileSync(hp, 'utf8')) : {};
  const lootDir = path.join(here, '..', 'out', 'Vorthanax_BP', 'loot_tables');
  const walk = (d, pre) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name), `${pre}${e.name}/`) : [`${pre}${e.name.replace(/\.json$/, '')}`]) : [];
  globalThis.__LOOT = walk(lootDir, '');
  // entity families from the built behavior pack (types the mock does not list itself)
  const entDir = path.join(here, '..', 'out', 'Vorthanax_BP', 'entities');
  globalThis.__FAMILIES = {};
  for (const f of fs.existsSync(entDir) ? fs.readdirSync(entDir) : []) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(entDir, f), 'utf8'))['minecraft:entity'];
      const fam = j?.components?.['minecraft:type_family']?.family;
      if (j && Array.isArray(fam)) globalThis.__FAMILIES[j.description.identifier] = fam;
    } catch (_) { }
  }
  globalThis.__STRUCTS = JSON.parse(fs.readFileSync(path.join(DST, 'realm_data.js'), 'utf8').match(/STRUCTS = (\{.*\});/)[1]);

  const safeErrs = new Map(); const tickErrs = []; const atks = {};
  globalThis.__SAFE_ERR = (e) => { const k = String(e && e.message || e); safeErrs.set(k, (safeErrs.get(k) || 0) + 1); };
  globalThis.__TICK_ERR = (e) => tickErrs.push(String(e && e.stack || e));
  globalThis.__ATK = (n, ph, g, key) => { const k = `${key}:${n}@P${ph}${g ? 'g' : 'a'}`; atks[k] = (atks[k] || 0) + 1; };

  const mc = await import('@minecraft/server');
  await import(path.join(DST, 'main.js'));
  const { world, system, STATS, __dims } = mc;
  world.afterEvents.worldLoad.fire({});

  let fails = 0;
  const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails++; };
  const tickN = async (n, f) => {
    for (let i = 0; i < n; i++) {
      system._step();
      if (f && f(system.currentTick) === false) return;
      if (i % 5 === 0) await new Promise((r) => setImmediate(r));   // let promise callbacks (ticking areas) run
    }
  };
  const addPlayer = (name, loc, dim) => {
    const p = new mc.Player(name, loc, dim);
    dim._ents.set(p.id, p);
    return p;
  };
  const report = (verbose = true) => {
    if (verbose) {
      console.log('attacks used:', atks);
      const pids = [...(STATS.pids || [])].sort();
      console.log('particles used:', pids.length, pids.join(','));
      console.log('sounds used:', [...(STATS.sids || [])].sort().join(','));
    }
    console.log('tick errors:', tickErrs.length, tickErrs.slice(0, 3));
    console.log('timer errors:', STATS.errors.length, STATS.errors.slice(0, 3));
    console.log('swallowed API errors:', [...safeErrs.entries()]);
    check(tickErrs.length === 0 && STATS.errors.length === 0, 'no script errors');
    console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
    process.exit(fails ? 1 : 0);
  };
  return {
    mc, world, system, STATS, check, tickN, addPlayer, report, atks,
    ow: __dims['minecraft:overworld'],
    rift: __dims['vorthanax:shattered_rift'],
    abyss: __dims['vorthanax:ember_abyss'],
    tide: __dims['vorthanax:tidewake_sea'],
    scar: __dims['vorthanax:glowscar_wastes'],
  };
}
