import { PData } from './data';

/**
 * Suit mods and skills (console-game style progression, on top of the stat points).
 *
 * Suit mods: passive perks, unlocked by hero level, two equipped at a time (Spider Wheel > Suits).
 * Skills: a three-branch tree bought with skill points (one per level, two per finished saga).
 */
export interface Mod {
  id: string;
  name: string;
  desc: string;
  level: number;
  icon: string;
}

export const MOD_SLOTS = 2;

export const MODS: Mod[] = [
  { id: 'heavy', name: 'Heavy Hitter', desc: '+20% damage on every hit.', level: 2, icon: 'textures/spidey/ui/menu/m_heavy' },
  { id: 'shock', name: 'Shock Absorbers', desc: '-40% fall, explosion and projectile damage.', level: 4,
    icon: 'textures/spidey/ui/menu/m_shock' },
  { id: 'websaver', name: 'Web Saver', desc: 'Web shots reload twice as fast.', level: 6, icon: 'textures/spidey/ui/menu/m_websaver' },
  { id: 'focus', name: 'Focus Booster', desc: '+50% Focus from every hit.', level: 8, icon: 'textures/spidey/ui/menu/m_focus' },
  { id: 'recovery', name: 'Quick Recovery', desc: 'Regenerate health while you fight.', level: 11,
    icon: 'textures/spidey/ui/menu/m_recovery' },
  { id: 'reflex', name: 'Spider Reflex', desc: '+15% chance to auto-dodge any hit.', level: 14, icon: 'textures/spidey/ui/menu/m_reflex' },
  { id: 'air', name: 'Air Superiority', desc: '+30% damage while you are in the air.', level: 17,
    icon: 'textures/spidey/ui/menu/m_air' },
  { id: 'gadgeteer', name: 'Gadgeteer', desc: 'Gadgets recharge 25% faster.', level: 20, icon: 'textures/spidey/ui/menu/m_gadgeteer' },
];

export const MOD_BY_ID: Record<string, Mod> = Object.fromEntries(MODS.map((m) => [m.id, m]));

export function hasMod(d: PData, id: string): boolean {
  return d.mods.includes(id);
}

export function modUnlocked(d: PData, m: Mod): boolean {
  return d.hero.level >= m.level;
}

export type Branch = 'fighter' | 'tech' | 'traversal';

export interface Skill {
  id: string;
  branch: Branch;
  name: string;
  desc: string;
  /** skills higher up a branch need the one before them */
  tier: number;
}

export const BRANCHES: { id: Branch; name: string; color: string; blurb: string }[] = [
  { id: 'fighter', name: 'Fighter', color: '§c', blurb: 'Combos, launchers and takedowns.' },
  { id: 'tech', name: 'Tech', color: '§b', blurb: 'Gadgets, drones and shields.' },
  { id: 'traversal', name: 'Traversal', color: '§a', blurb: 'Swinging, launching and diving.' },
];

export const SKILLS: Skill[] = [
  { id: 'combo_master', branch: 'fighter', tier: 1, name: 'Combo Master', desc: 'Combos last 50% longer between hits.' },
  { id: 'launcher_plus', branch: 'fighter', tier: 2, name: 'Bigger Launcher', desc: 'Launchers deal +4 damage and go higher.' },
  { id: 'takedown_plus', branch: 'fighter', tier: 3, name: 'Quick Takedown', desc: 'Takedowns need only 75% Focus.' },
  { id: 'finisher_heal', branch: 'fighter', tier: 4, name: 'Second Wind', desc: 'Every takedown heals 6 health.' },
  { id: 'gadget_overclock', branch: 'tech', tier: 1, name: 'Overclock', desc: 'Gadgets recharge 15% faster.' },
  { id: 'shock_web', branch: 'tech', tier: 2, name: 'Chain Lightning', desc: 'Electric Web jumps to 3 more enemies.' },
  { id: 'double_drones', branch: 'tech', tier: 3, name: 'Drone Squad', desc: 'Spider-Drones: two extra drones.' },
  { id: 'shield_plus', branch: 'tech', tier: 4, name: 'Reinforced Shield', desc: 'Web Shield takes 6 more hits.' },
  { id: 'swing_boost', branch: 'traversal', tier: 1, name: 'Swing Boost', desc: '+10% swing speed.' },
  { id: 'launch_plus', branch: 'traversal', tier: 2, name: 'Point Launch+', desc: 'Point launches fling you higher and farther.' },
  { id: 'dive_master', branch: 'traversal', tier: 3, name: 'Dive Bomb', desc: 'Dive slams hit +4 harder in a 50% bigger area.' },
  { id: 'wall_sprint', branch: 'traversal', tier: 4, name: 'Wall Sprint', desc: 'Crawl and run on walls much faster.' },
];

export const SKILL_BY_ID: Record<string, Skill> = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

export function hasSkill(d: PData, id: string): boolean {
  return d.skills.includes(id);
}

export function skillPointsEarned(d: PData): number {
  return Math.max(0, d.hero.level - 1) + d.done.length * 2 + 1;
}

export function skillPoints(d: PData): number {
  return Math.max(0, skillPointsEarned(d) - d.skills.length);
}

export function canLearn(d: PData, s: Skill): { ok: boolean; why: string } {
  if (hasSkill(d, s.id)) return { ok: false, why: 'Learned' };
  const prev = SKILLS.find((k) => k.branch === s.branch && k.tier === s.tier - 1);
  if (prev && !hasSkill(d, prev.id)) return { ok: false, why: `Needs ${prev.name}` };
  if (skillPoints(d) < 1) return { ok: false, why: 'No skill points' };
  return { ok: true, why: '' };
}
