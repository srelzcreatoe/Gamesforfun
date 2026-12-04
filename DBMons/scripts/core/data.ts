// Game data bundled from /data (esbuild inlines the JSON).
import speciesJson from '../../data/species.json';
import movesJson from '../../data/moves.json';
import typesJson from '../../data/types.json';
import abilitiesJson from '../../data/abilities.json';
import naturesJson from '../../data/natures.json';
import type { Species, Move, TypeInfo, Ability, Nature, TypeKey } from './types';

export const SPECIES: Species[] = speciesJson as unknown as Species[];
export const MOVES: Move[] = movesJson as unknown as Move[];
export const TYPES: Record<TypeKey, TypeInfo> = (typesJson as any).types;
export const TYPE_ORDER: TypeKey[] = (typesJson as any).order as TypeKey[];
export const ABILITIES: Record<string, Ability> = abilitiesJson as unknown as Record<string, Ability>;
export const NATURES: Nature[] = naturesJson as unknown as Nature[];

export const SPECIES_BY_KEY: Record<string, Species> = Object.fromEntries(SPECIES.map((s) => [s.key, s]));
export const SPECIES_BY_ID: Record<number, Species> = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
export const MOVE_BY_KEY: Record<string, Move> = Object.fromEntries(MOVES.map((m) => [m.key, m]));

import itemsJson from '../../data/items.json';
export interface ItemDef {
  key: string; name: string; cat: 'capsule' | 'medicine' | 'berry' | 'candy' | 'key' | 'crystal';
  price: number; badges: number; color: string; desc: string;
  rate?: number; cond?: string; bonus?: number;          // capsules
  heal?: number; cure?: boolean; revive?: number; pp?: number; friend?: number; // medicine / berries
  levels?: number; xpgain?: number; type?: string;       // candies / crystals
}
export const ITEMS: ItemDef[] = itemsJson as unknown as ItemDef[];
export const ITEM_BY_KEY: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((i) => [i.key, i]));
