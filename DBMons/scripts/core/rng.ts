// Small seedable RNG helpers. Everything random in the battle / progression engine goes through an
// `Rng` so that tests (and replays) are fully deterministic given a seed.

/** A random source returning a float in [0, 1). `Math.random` satisfies this type. */
export type Rng = () => number;

/** mulberry32: tiny, fast 32-bit PRNG with good enough statistics for games. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Creates a seeded RNG; with no seed a random one is drawn from Math.random. */
export function makeRng(seed?: number): Rng {
  return mulberry32(seed ?? Math.floor(Math.random() * 0xffffffff));
}

/** Integer in [min, max] (inclusive). */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Random element of a non-empty array. */
export function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

/** True with probability pct/100. */
export function chance(rng: Rng, pct: number): boolean {
  return rng() * 100 < pct;
}

/** FNV-1a 32-bit string hash (unsigned). Used for deterministic, data-derived choices. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // final avalanche so that similar strings spread well
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}
