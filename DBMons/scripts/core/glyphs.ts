// Custom font glyphs (see data/glyphs.json and tools/gen/ui.mjs).
import G from '../../data/glyphs.json';
import { TYPE_ORDER } from './data';

const ch = (page: number, i: number) => String.fromCharCode((page << 8) + i);
export const speciesGlyph = (id: number) => ch(0xe2, Math.max(0, id - 1));
export const typeGlyph = (t: string) => ch(0xe1, G.types + Math.max(0, TYPE_ORDER.indexOf(t as any)));
export const statusGlyph = (st: string) => ((G.status as Record<string, number>)[st] !== undefined ? ch(0xe1, (G.status as Record<string, number>)[st]) : '');
export const icon = (k: keyof typeof G.icons) => ch(0xe1, G.icons[k]);
export const badgeGlyph = (i: number, earned: boolean) => (earned ? ch(0xe1, G.badges + i) : ch(0xe1, G.icons.badge_empty));

/** Segmented HP bar made of glyphs: `segs` cells, each with 9 fill states, colour by ratio. */
export function hpBar(hp: number, max: number, segs = 6): string {
  const r = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
  const c = r > 0.5 ? 0 : r > 0.2 ? 1 : 2;
  let units = Math.round(r * segs * 8);
  if (hp > 0 && units === 0) units = 1;
  let s = ch(0xe1, G.hpCapL);
  for (let i = 0; i < segs; i++) {
    const f = Math.max(0, Math.min(8, units - i * 8));
    s += ch(0xe1, G.hp + c * 9 + f);
  }
  return s + ch(0xe1, G.hpCapR);
}
export function xpBar(ratio: number, segs = 6): string {
  let units = Math.round(Math.max(0, Math.min(1, ratio)) * segs * 8);
  let s = '';
  for (let i = 0; i < segs; i++) s += ch(0xe1, G.xp + Math.max(0, Math.min(8, units - i * 8)));
  return s;
}
