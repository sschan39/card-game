import type { EffectVisualView, ManaColor } from '@card-game/protocol';
import settings from './animations.json';

export type AnimationPalette = ManaColor | 'neutral';
type Piece = { description: string; shape: string; durationMs: number };
export type AnimationMark = Piece & {
  frames: { at: number; scale: number; opacity: number; riseRem?: number; rotationDeg?: number }[];
};
export type ImpactRecipe = { description: string; projectile?: string; burst: string; mark?: string; palette?: AnimationPalette };

const projectiles: Readonly<Record<string, Piece>> = settings.projectiles;
const bursts: Readonly<Record<string, Piece>> = settings.bursts;
const impactRecipes: Readonly<Record<string, ImpactRecipe>> = settings.impactRecipes;
const damageByColor: Readonly<Partial<Record<AnimationPalette, string>>> = settings.damageByColor;
const damageByCard: Readonly<Record<string, string>> = settings.damageByCard;
const marks: Readonly<Record<string, AnimationMark>> = settings.marks;
const effectRecipes: Readonly<Record<EffectVisualView['kind'], string>> = settings.effectRecipes;

function entry<T>(collection: Readonly<Record<string, T>>, name: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(collection, name) ? collection[name] : undefined;
}

function requireSetting(valid: boolean, path: string) {
  if (!valid) throw new Error(`Check ${path} in config/animations.json`);
}

const duration = (value: number) => Number.isFinite(value) && value > 0 && value <= 5000;
const fraction = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1;
const described = (value: string) => typeof value === 'string' && value.trim().length > 0;
const hex = /^#[a-f\d]{6}$/i;
for (const [name, value] of Object.entries(settings.timing)) requireSetting(duration(value), 'timing.' + name);
for (const [name, colors] of Object.entries(settings.palettes)) {
  requireSetting(hex.test(colors.glow) && hex.test(colors.core), 'palettes.' + name + ' (use #RRGGBB colors)');
}
for (const [name, library, shapes] of [
  ['projectiles', projectiles, ['bolt', 'flame']],
  ['bursts', bursts, ['ring', 'embers', 'frost', 'clash']],
  ['marks', marks, ['draw', 'heal', 'counter', 'grow', 'destroy']],
] as const) {
  for (const [id, piece] of Object.entries(library)) {
    requireSetting(described(piece.description) && duration(piece.durationMs) && shapes.some(shape => shape === piece.shape), name + '.' + id);
  }
}
for (const [name, recipe] of Object.entries(impactRecipes)) {
  requireSetting(described(recipe.description), 'impactRecipes.' + name + '.description');
  requireSetting(Boolean(entry(bursts, recipe.burst)), 'impactRecipes.' + name + '.burst');
  if (recipe.projectile !== undefined) requireSetting(Boolean(entry(projectiles, recipe.projectile)), 'impactRecipes.' + name + '.projectile');
  if (recipe.mark !== undefined) requireSetting(Boolean(entry(marks, recipe.mark)), 'impactRecipes.' + name + '.mark');
  if (recipe.palette !== undefined) requireSetting(Boolean(entry(settings.palettes, recipe.palette)), 'impactRecipes.' + name + '.palette');
}
for (const name of ['standard', 'combat']) requireSetting(Boolean(entry(impactRecipes, name)), 'impactRecipes.' + name);
for (const [name, recipe] of Object.entries(damageByColor)) {
  requireSetting(Boolean(entry(settings.palettes, name) && entry(impactRecipes, recipe)), 'damageByColor.' + name);
}
for (const [name, recipe] of Object.entries(damageByCard)) {
  requireSetting(Boolean(entry(impactRecipes, recipe)), 'damageByCard.' + name);
}
for (const [name, mark] of Object.entries(marks)) {
  requireSetting(mark.frames.length >= 2 && mark.frames[0].at === 0 && mark.frames[mark.frames.length - 1].at === 1 &&
    mark.frames.every((frame, index) => fraction(frame.opacity) && Number.isFinite(frame.scale) && frame.scale > 0 &&
      Number.isFinite(frame.riseRem ?? 0) && Number.isFinite(frame.rotationDeg ?? 0) &&
      (index === 0 || frame.at > mark.frames[index - 1].at)), 'marks.' + name + '.frames');
}
for (const [kind, mark] of Object.entries(effectRecipes)) requireSetting(Boolean(entry(marks, mark)), 'effectRecipes.' + kind);
for (const [kind, sound] of Object.entries(settings.sounds)) {
  requireSetting(duration(sound.durationMs) && sound.durationMs >= 20 && sound.startHz > 0 && sound.endHz > 0 &&
    fraction(sound.volume), 'sounds.' + kind);
}

export const motionTiming = Object.freeze(settings.timing);
export const matchSounds = settings.sounds;
export const animationLibrary = { projectiles, bursts, marks, impactRecipes, damageByColor, palettes: settings.palettes };

export function impactParts(style: AnimationPalette | 'combat', sourceCardId?: string) {
  const recipeName = style === 'combat' ? 'combat' :
    (sourceCardId ? entry(damageByCard, sourceCardId) : undefined) ?? damageByColor[style] ?? 'standard';
  return resolveImpactRecipe(impactRecipes[recipeName], style === 'combat' ? 'neutral' : style);
}

export function resolveImpactRecipe(recipe: ImpactRecipe, fallbackPalette: AnimationPalette) {
  return {
    projectile: recipe.projectile ? projectiles[recipe.projectile] : undefined,
    burst: bursts[recipe.burst],
    mark: recipe.mark ? marks[recipe.mark] : undefined,
    palette: recipe.palette ?? fallbackPalette,
  };
}

export function effectMark(kind: EffectVisualView['kind']): AnimationMark {
  return marks[effectRecipes[kind]];
}

export function setAnimationPalette(element: HTMLElement, palette: AnimationPalette) {
  const colors = settings.palettes[palette];
  element.style.setProperty('--impact', colors.glow);
  element.style.setProperty('--core', colors.core);
}
