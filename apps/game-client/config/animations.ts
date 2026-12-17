import type { DepartureVisualView, MarkVisualView } from '@card-game/protocol';
import { MatchAnimationsSchema, SequenceRecipeExportSchema, type AnimationPalette, type AnimationMark, type ImpactRecipe } from './animation-schema';
import input from './animations.json';

export type { AnimationPalette, AnimationMark, CastSequenceRecipe, DepartureRecipe, ImpactRecipe } from './animation-schema';

const parsed = MatchAnimationsSchema.safeParse(input);
if (!parsed.success) {
  throw new Error(parsed.error.issues.map(issue => `Check ${issue.path.join('.') || 'schema'} in config/animations.json. ${issue.message}`).join('\n'));
}
const { projectiles, bursts, marks, palettes, impactRecipes, damageByColor, damageByCard, effectRecipes, departureRecipes, sequenceRecipes } = parsed.data;

export const motionTiming = Object.freeze(parsed.data.timing);
export const feedbackRecipes = parsed.data.feedbackRecipes;
export const pulsePalettes = parsed.data.pulsePalettes;
export const matchSounds = parsed.data.sounds;
export const animationLibrary = { projectiles, bursts, marks, impactRecipes, damageByCard, damageByColor, palettes, departureRecipes, sequenceRecipes };
export const PlayableSequenceExportSchema = SequenceRecipeExportSchema.refine(
  ({ recipe }) => Object.prototype.hasOwnProperty.call(impactRecipes, recipe.impact.recipe),
  { path: ['recipe', 'impact', 'recipe'], message: 'Choose an effect recipe in this animation library.' },
);

export function impactParts(style: AnimationPalette | 'combat', sourceCardId?: string) {
  const cardRecipe = sourceCardId && Object.prototype.hasOwnProperty.call(damageByCard, sourceCardId)
    ? damageByCard[sourceCardId] : undefined;
  const recipeName = style === 'combat' ? 'combat' : cardRecipe ?? damageByColor[style] ?? 'standard';
  return resolveImpactRecipe(impactRecipes[recipeName], style === 'combat' ? 'neutral' : style);
}

export function resolveImpactRecipe(recipe: ImpactRecipe, fallbackPalette: AnimationPalette) {
  const projectile = recipe.projectile ? projectiles[recipe.projectile] : undefined;
  const burst = bursts[recipe.burst];
  return {
    projectile: projectile && recipe.timing?.projectileMs ? { ...projectile, durationMs: recipe.timing.projectileMs } : projectile,
    burst: recipe.timing?.burstMs ? { ...burst, durationMs: recipe.timing.burstMs } : burst,
    mark: recipe.mark ? marks[recipe.mark] : undefined,
    palette: recipe.palette ?? fallbackPalette,
    sound: recipe.sound,
  };
}

export function departureRecipeFor({ kind, cause, destination }: Pick<DepartureVisualView, 'kind' | 'cause' | 'destination'>) {
  const match = Object.entries(departureRecipes).find(([, { when }]) =>
    when.kind === kind && when.cause === cause && when.destination === destination);
  return match ? { id: match[0], recipe: match[1] } : undefined;
}

export function effectMark(kind: MarkVisualView['kind']): AnimationMark {
  return marks[effectRecipes[kind]];
}

export function setAnimationPalette(element: HTMLElement, palette: AnimationPalette) {
  const colors = palettes[palette];
  element.style.setProperty('--impact', colors.glow);
  element.style.setProperty('--core', colors.core);
}
