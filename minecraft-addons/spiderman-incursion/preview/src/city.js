// Builds the Earth-96283 city for previews by running the SAME generator the
// add-on runs in-game, then meshing visible faces with procedural block tiles.
// (Block tiles are approximations drawn here, not Minecraft's textures.)
import * as THREE from 'three';
import { generateCity, SIZE } from '../../src/citygen.ts';

const Y_MIN = -30, Y_MAX = 155; // the game clips at 255 - ORIGIN.y (100)
const HY = Y_MAX - Y_MIN;

// block -> [base color, pattern, emissive]
const STYLE = {
  'minecraft:stone': ['#7d7d7d', 'noise'], 'minecraft:cobbled_deepslate': ['#4d4d52', 'cobble'],
  'minecraft:deepslate': ['#55555a', 'noise'], 'minecraft:tuff': ['#6b6d62', 'noise'], 'minecraft:blackstone': ['#2c2830', 'noise'],
  'minecraft:dirt': ['#6b4a32', 'noise'], 'minecraft:black_concrete': ['#16171b', 'flat'], 'minecraft:gray_concrete': ['#3e4145', 'flat'],
  'minecraft:yellow_concrete': ['#f0ae15', 'flat'], 'minecraft:white_concrete': ['#cfd5d6', 'flat'], 'minecraft:smooth_stone': ['#9e9e9e', 'smooth'],
  'minecraft:stone_bricks': ['#7a7a7a', 'bricks'], 'minecraft:brick_block': ['#965a4a', 'bricks'], 'minecraft:cracked_stone_bricks': ['#737373', 'bricks'],
  'minecraft:mossy_stone_bricks': ['#6f7a5c', 'bricks'],
  'minecraft:light_gray_concrete': ['#8e8e86', 'flat'], 'minecraft:polished_andesite': ['#848786', 'smooth'],
  'minecraft:cut_sandstone': ['#d8c690', 'smooth'], 'minecraft:light_blue_stained_glass': ['#7fb2d8', 'glass'],
  'minecraft:gray_stained_glass': ['#4c5258', 'glass'], 'minecraft:black_stained_glass': ['#1b1c22', 'glass'],
  'minecraft:shroomlight': ['#ffb04a', 'flat', true], 'minecraft:sea_lantern': ['#d8eef0', 'flat', true],
  'minecraft:iron_block': ['#d8d8d8', 'smooth'], 'minecraft:iron_bars': ['#7a7a7a', 'bars'], 'minecraft:cobblestone': ['#6e6e6e', 'cobble'],
  'minecraft:gravel': ['#857f7c', 'noise'], 'minecraft:coal_block': ['#141414', 'noise'], 'minecraft:magma': ['#b5461a', 'noise', true],
  'minecraft:netherrack': ['#6e2b2b', 'noise'], 'minecraft:fire': ['#ff8a1e', 'fire', true], 'minecraft:obsidian': ['#140f22', 'noise'],
  'minecraft:crying_obsidian': ['#3a1466', 'noise', true], 'minecraft:magenta_stained_glass': ['#b44ac0', 'glass', true],
  'minecraft:red_stained_glass': ['#a8302c', 'glass', true], 'minecraft:blue_stained_glass': ['#3348a8', 'glass', true], 'minecraft:yellow_stained_glass': ['#e5d33a', 'glass', true],
  'minecraft:bell': ['#f2c94c', 'smooth'], 'minecraft:red_concrete': ['#8e2121', 'flat'], 'minecraft:blue_concrete': ['#2c2e8f', 'flat'],
  'minecraft:white_terracotta': ['#d1b2a1', 'noise'], 'minecraft:light_gray_terracotta': ['#876a61', 'noise'], 'minecraft:deepslate_tiles': ['#36363a', 'bricks'],
  'minecraft:grass_block': ['#5d7a3a', 'noise'], 'minecraft:stripped_dark_oak_log': ['#5a4430', 'planks'], 'minecraft:polished_deepslate': ['#48484c', 'smooth'],
  'minecraft:polished_blackstone_bricks': ['#302a32', 'bricks'], 'minecraft:lantern': ['#ffcf6b', 'flat', true], 'minecraft:granite': ['#9a6a58', 'noise'],
  'minecraft:birch_planks': ['#c8b77a', 'planks'], 'minecraft:spruce_planks': ['#6b4f2f', 'planks'], 'minecraft:spruce_fence': ['#6b4f2f', 'planks'],
  'minecraft:glass': ['#c8e0ea', 'glass'], 'minecraft:rail': ['#7a6a5a', 'bars'],
  'minecraft:campfire': ['#ff9a2e', 'fire', true], 'minecraft:soul_campfire': ['#5fe0ff', 'fire', true],
  'minecraft:hay_block': ['#b8962c', 'planks'], 'minecraft:amethyst_block': ['#9a5cc6', 'noise', true],
  'minecraft:purple_stained_glass': ['#7b3fb0', 'glass', true], 'minecraft:gray_concrete_powder': ['#5b5e62', 'noise'],
  'minecraft:smooth_basalt': ['#47464b', 'smooth'],
  'minecraft:glass_pane': ['#c8e0ea', 'glass'], 'minecraft:oak_planks': ['#a8834f', 'planks'], 'minecraft:dark_oak_planks': ['#4a3220', 'planks'],
  'minecraft:stripped_spruce_log': ['#7a5a38', 'planks'], 'minecraft:oak_log': ['#6b5232', 'planks'], 'minecraft:oak_leaves': ['#3f7a2a', 'noise'],
  'minecraft:polished_blackstone_wall': ['#302a32', 'bricks'], 'minecraft:cobblestone_wall': ['#6e6e6e', 'cobble'],
  'minecraft:orange_concrete': ['#e06100', 'flat'], 'minecraft:green_concrete': ['#495b24', 'flat'],
  'minecraft:lime_concrete': ['#5ea918', 'flat'], 'minecraft:red_wool': ['#a02722', 'noise'], 'minecraft:blue_wool': ['#35399d', 'noise'],
  'minecraft:white_wool': ['#e9ecec', 'noise'], 'minecraft:gray_wool': ['#3e4447', 'noise'], 'minecraft:cyan_wool': ['#158991', 'noise'],
  'minecraft:brown_wool': ['#724728', 'noise'], 'minecraft:red_carpet': ['#a02722', 'noise'], 'minecraft:light_gray_carpet': ['#8e8e86', 'noise'],
  'minecraft:blue_carpet': ['#35399d', 'noise'], 'minecraft:bookshelf': ['#7a5a38', 'bricks'], 'minecraft:crafting_table': ['#8a6a3a', 'planks'],
  'minecraft:furnace': ['#6e6e6e', 'smooth'], 'minecraft:cauldron': ['#3a3a3a', 'bars'], 'minecraft:brewing_stand': ['#c8b060', 'bars'],
  'minecraft:barrel': ['#7a5a38', 'planks'], 'minecraft:chest': ['#a8782c', 'planks'], 'minecraft:verdant_froglight': ['#cfe8a0', 'flat', true],
  'minecraft:redstone_lamp': ['#6b3a22', 'noise'], 'minecraft:quartz_block': ['#ece6df', 'smooth'], 'minecraft:quartz_pillar': ['#ece6df', 'planks'],
  'minecraft:smooth_quartz': ['#ece6df', 'flat'], 'minecraft:cyan_stained_glass': ['#4c9cb0', 'glass'], 'minecraft:light_gray_stained_glass': ['#9a9a9a', 'glass'],
  'minecraft:lime_stained_glass': ['#7fcc19', 'glass', true], 'minecraft:green_stained_glass': ['#5a7a2a', 'glass'], 'minecraft:water': ['#2f5fd0', 'glass'],
  'minecraft:sand': ['#dbcfa3', 'noise'], 'minecraft:sandstone': ['#d8c690', 'bricks'], 'minecraft:smooth_sandstone': ['#dccf9e', 'flat'],
  'minecraft:chiseled_sandstone': ['#d8c690', 'smooth'], 'minecraft:waxed_copper': ['#c0694e', 'smooth'], 'minecraft:waxed_oxidized_copper': ['#52a184', 'smooth'],
  'minecraft:lightning_rod': ['#c0694e', 'bars'], 'minecraft:end_rod': ['#f0eadc', 'bars', true], 'minecraft:slime': ['#76be6d', 'glass'],
  'minecraft:moss_block': ['#596e2d', 'noise'], 'minecraft:mossy_cobblestone': ['#6a7a5a', 'cobble'], 'minecraft:orange_terracotta': ['#a05325', 'noise'],
  'minecraft:flower_pot': ['#7a4030', 'flat'], 'minecraft:ladder': ['#8a6a3a', 'bars'], 'minecraft:iron_trapdoor': ['#c8c8c8', 'bars'],
  'minecraft:spruce_trapdoor': ['#6b4f2f', 'planks'], 'minecraft:stone_brick_slab': ['#7a7a7a', 'bricks'], 'minecraft:dark_oak_slab': ['#4a3220', 'planks'],
  'minecraft:blackstone_slab': ['#2c2830', 'noise'], 'minecraft:red_sandstone_slab': ['#b5612a', 'smooth'], 'minecraft:stone_brick_stairs': ['#7a7a7a', 'bricks'],
  'minecraft:mud': ['#3c393d', 'noise'], 'minecraft:podzol': ['#5b3f18', 'noise'], 'minecraft:jungle_log': ['#554419', 'planks'],
  'minecraft:jungle_leaves': ['#30770c', 'noise'], 'minecraft:azalea_leaves': ['#5a732c', 'noise'], 'minecraft:bone_block': ['#e1ddc9', 'smooth'],
  'minecraft:gold_block': ['#f6d03d', 'smooth'], 'minecraft:lapis_block': ['#1e438c', 'noise'], 'minecraft:ochre_froglight': ['#fbf5ce', 'flat', true],
  'minecraft:red_sandstone': ['#b5612a', 'bricks'], 'minecraft:black_concrete_powder': ['#191a1f', 'noise'], 'minecraft:sculk': ['#0d1f26', 'noise'],
  'minecraft:pearlescent_froglight': ['#f5ecf2', 'flat', true], 'minecraft:polished_blackstone': ['#353139', 'smooth'], 'minecraft:deepslate_bricks': ['#46464a', 'bricks'],
  'minecraft:dark_prismarine': ['#335b4b', 'bricks'], 'minecraft:emerald_block': ['#2acb58', 'smooth'], 'minecraft:gilded_blackstone': ['#4a3a28', 'noise'],
  'minecraft:soul_lantern': ['#8fe8f0', 'flat', true], 'minecraft:soul_sand': ['#513e33', 'noise'], 'minecraft:soul_soil': ['#4b3a2e', 'noise'],
  'minecraft:crimson_nylium': ['#7a1f1f', 'noise'],
  'minecraft:dark_oak_stairs': ['#4a3220', 'planks'], 'minecraft:spruce_stairs': ['#6b4f2f', 'planks'], 'minecraft:chiseled_stone_bricks': ['#7a7a7a', 'smooth'],
};

function tile(ctx, x0, y0, [hex, pat], seed) {
  const base = new THREE.Color(hex).convertLinearToSRGB(); // keep canvas values in sRGB
  let s = seed * 9973 + 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let f = 1 + (r() - 0.5) * (pat === 'flat' ? 0.06 : pat === 'smooth' ? 0.08 : 0.22);
      if (pat === 'bricks') { if (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7) f *= 0.72; }
      if (pat === 'cobble') { if ((x * 7 + y * 3) % 5 === 0) f *= 0.7; }
      if (pat === 'planks') { if (y % 4 === 3) f *= 0.75; }
      if (pat === 'glass') { f = (x === 0 || y === 0 || x === 15 || y === 15) ? 0.75 : (x - y === 3 || x - y === 4) ? 1.35 : 1.0; }
      if (pat === 'bars') { if (x % 5 !== 2 && y % 15 !== 0) { ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.clearRect(x0 + x, y0 + y, 1, 1); continue; } }
      if (pat === 'fire') { f = 0.8 + 0.6 * (1 - y / 16) * r(); }
      const c = base.clone().multiplyScalar(f);
      ctx.fillStyle = `rgb(${Math.min(255, c.r * 255) | 0},${Math.min(255, c.g * 255) | 0},${Math.min(255, c.b * 255) | 0})`;
      ctx.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
}

export function runGenerator(gen = generateCity, SX = SIZE, SZ = SIZE, prefill = null) {
  const ids = ['minecraft:air'];
  const idx = { 'minecraft:air': 0 };
  const grid = new Uint8Array(SX * SZ * HY);
  const at = (x, y, z) => (y - Y_MIN) * SX * SZ + z * SX + x;
  const id = (b) => (idx[b] ??= (ids.push(b), ids.length - 1));
  const sink = {
    set(x, y, z, b) {
      if (x < 0 || z < 0 || x >= SX || z >= SZ || y < Y_MIN || y >= Y_MAX) return;
      b = b.split('[')[0];
      if (b === 'minecraft:light_block_15') return; // invisible
      grid[at(x, y, z)] = id(b);
    },
    fill(x0, y0, z0, x1, y1, z1, b) {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
          for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, z, b);
    },
  };
  if (prefill) prefill(sink);
  for (const _ of gen(sink)) { /* run to completion */ }
  return { grid, ids, at };
}

export async function buildCity(scene, { origin = [0, 0, 0], gen = generateCity, w = SIZE, d = SIZE, prefill = null } = {}) {
  const SX = w, SZ = d;
  const { grid, ids, at } = runGenerator(gen, SX, SZ, prefill);
  // atlas
  const n = ids.length;
  const cols = 16;
  const cv = document.createElement('canvas');
  cv.width = cols * 16; cv.height = Math.ceil(n / cols) * 16;
  const ctx = cv.getContext('2d');
  const emissive = new Set();
  ids.forEach((b, k) => {
    if (!k) return;
    const st = STYLE[b] || ['#ff00ff', 'flat'];
    if (st[2]) emissive.add(k);
    tile(ctx, (k % cols) * 16, Math.floor(k / cols) * 16, st, k);
  });
  const atlas = new THREE.CanvasTexture(cv);
  atlas.magFilter = THREE.NearestFilter; atlas.minFilter = THREE.NearestFilter; atlas.flipY = false;
  atlas.colorSpace = THREE.SRGBColorSpace;
  const transparent = new Set(['minecraft:iron_bars', 'minecraft:fire', 'minecraft:rail', 'minecraft:spruce_fence', 'minecraft:lantern', 'minecraft:bell', 'minecraft:glass_pane', 'minecraft:ladder', 'minecraft:iron_trapdoor', 'minecraft:oak_leaves', 'minecraft:water', 'minecraft:end_rod', 'minecraft:lightning_rod', 'minecraft:brewing_stand', 'minecraft:cauldron', 'minecraft:flower_pot'].map((b) => ids.indexOf(b)).filter((k) => k > 0));

  const buckets = { lit: { p: [], n: [], u: [], c: [] }, glow: { p: [], n: [], u: [], c: [] } };
  const get = (x, y, z) => (x < 0 || z < 0 || x >= SX || z >= SZ || y < Y_MIN || y >= Y_MAX) ? 0 : grid[at(x, y, z)];
  const DIRS = [
    [1, 0, 0, [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]], 0.8], [-1, 0, 0, [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], 0.8],
    [0, 1, 0, [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], 1.0], [0, -1, 0, [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], 0.5],
    [0, 0, 1, [[1, 1, 1], [0, 1, 1], [0, 0, 1], [1, 0, 1]], 0.9], [0, 0, -1, [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]], 0.9],
  ];
  // which quads are wound against their face normal (DoubleSide would flip their lighting)
  const flip = DIRS.map(([dx, dy, dz, q]) => {
    const e1 = q[1].map((v, i) => v - q[0][i]), e2 = q[2].map((v, i) => v - q[0][i]);
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    return c[0] * dx + c[1] * dy + c[2] * dz < 0;
  });
  for (let y = Y_MIN; y < Y_MAX; y++) {
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const b = grid[at(x, y, z)];
        if (!b) continue;
        for (let di = 0; di < 6; di++) {
          const [dx, dy, dz, quad, shadeF] = DIRS[di];
          const nb = get(x + dx, y + dy, z + dz);
          if (nb && !transparent.has(nb) && !transparent.has(b)) continue;
          if (nb === b) continue;
          const bucket = emissive.has(b) ? buckets.glow : buckets.lit;
          const u0 = (b % cols) * 16 / cv.width, v0 = Math.floor(b / cols) * 16 / cv.height;
          const du = 16 / cv.width, dv = 16 / cv.height;
          const uvs = [[u0, v0], [u0 + du, v0], [u0 + du, v0 + dv], [u0, v0 + dv]];
          const ao = 0.85 + 0.15 * Math.min(1, (y + 4) / 30);
          const base = bucket.p.length / 3;
          for (let k = 0; k < 4; k++) {
            const [qx, qy, qz] = quad[k];
            bucket.p.push(origin[0] + x + qx, origin[1] + y + qy, origin[2] + z + qz);
            bucket.n.push(dx, dy, dz);
            bucket.u.push(...uvs[k]);
            const f = shadeF * ao;
            bucket.c.push(f, f, f);
          }
          if (flip[di]) (bucket.i ??= []).push(base, base + 2, base + 1, base, base + 3, base + 2);
          else (bucket.i ??= []).push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }
  for (const [name, bkt] of Object.entries(buckets)) {
    if (!bkt.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bkt.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bkt.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bkt.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(bkt.c, 3));
    g.setIndex(bkt.i);
    const mat = name === 'glow'
      ? new THREE.MeshBasicMaterial({ map: atlas, vertexColors: false, alphaTest: 0.5, side: THREE.DoubleSide })
      : new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(g, mat));
  }
  // world-space solidity test, used by scenes to pick web anchors like the add-on does
  const solid = (wx, wy, wz) => get(Math.floor(wx - origin[0]), Math.floor(wy - origin[1]), Math.floor(wz - origin[2])) > 0;
  return { avenueX: origin[0] + 75.5, solid };
}
