import { z } from 'zod';
import { DepartureConditionSchema } from '@card-game/protocol';

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const description = z.string().trim().min(1).max(240);
const duration = z.number().positive().max(5000);
const fraction = z.number().min(0).max(1);
const palette = z.enum(['neutral', 'red', 'blue', 'white', 'black', 'green', 'yellow']);
const hex = z.string().regex(/^#[a-f\d]{6}$/i);
const piece = z.strictObject({ description, durationMs: duration });
const emphasis = z.enum(['edge', 'absorb', 'cross', 'dissolve']);
export type EmphasisShape = z.infer<typeof emphasis>;
const pulseTone = z.enum(['scorch', 'status', 'weakening', 'expire', 'mana', 'shield', 'restriction']);
export type PulseTone = z.infer<typeof pulseTone>;
const projectile = piece.extend({ shape: z.enum(['bolt', 'flame', 'solar-comet']) });
const burst = piece.extend({ shape: z.enum(['ring', 'embers', 'frost', 'clash', 'solar-impact']) });
const frame = z.strictObject({
  at: fraction, scale: z.number().positive(), opacity: fraction,
  riseRem: z.number().optional(), rotationDeg: z.number().optional(),
});
const mark = piece.extend({
  shape: z.enum(['draw', 'heal', 'counter', 'grow', 'destroy']),
  frames: z.array(frame).min(2).refine(frames => frames[0]?.at === 0 && frames[frames.length - 1]?.at === 1
    && frames.every((value, index) => index === 0 || value.at > frames[index - 1].at),
  'Keyframes must increase from 0 to 1.'),
});
export const ImpactRecipeSchema = z.strictObject({
  description, projectile: id.optional(), burst: id, mark: id.optional(), palette: palette.optional(),
  timing: z.strictObject({ projectileMs: duration.optional(), burstMs: duration.optional() }).optional(),
  sound: z.enum(['inferno', 'chime']).optional(),
});
const track = z.strictObject({ atMs: z.number().int().min(0).max(5000), durationMs: duration });
const departureTrack = z.discriminatedUnion('piece', [
  track.extend({ piece: z.literal('char-card') }),
  track.extend({ piece: z.literal('card-flight'), lift: z.boolean().optional() }),
  track.extend({ piece: z.literal('embers'), count: z.number().int().min(1).max(36) }),
  track.extend({ piece: z.literal('pile-pulse') }),
]);
export const DepartureRecipeSchema = z.strictObject({
  description, when: DepartureConditionSchema, palette,
  tracks: z.array(departureTrack).nonempty().max(3),
}).superRefine(({ tracks }, ctx) => {
  const pieces = new Set<string>();
  tracks.forEach((step, index) => {
    if (pieces.has(step.piece)) ctx.addIssue({ code: 'custom', path: ['tracks', index, 'piece'], message: 'Each piece can appear once.' });
    if (step.atMs + step.durationMs > 5000) ctx.addIssue({ code: 'custom', path: ['tracks', index], message: 'The departure must finish within 5000 ms.' });
    pieces.add(step.piece);
  });
  if (Number(pieces.has('char-card')) + Number(pieces.has('card-flight')) !== 1) {
    ctx.addIssue({ code: 'custom', path: ['tracks'], message: 'Choose one card disappearance piece.' });
  }
});
export const DepartureRecipeExportSchema = z.strictObject({
  schemaVersion: z.literal(1), kind: z.literal('departure-recipe'), id, recipe: DepartureRecipeSchema,
});
const beatDuration = z.number().int().min(80).max(3000);
export const CastSequenceRecipeSchema = z.strictObject({
  scenario: z.literal('cast-to-resolution'),
  description,
  palette,
  paymentMs: beatDuration,
  castMs: beatDuration,
  targetMs: beatDuration,
  counterMs: beatDuration,
  departureMs: beatDuration,
  impact: z.strictObject({
    recipe: id,
    projectileMs: beatDuration.optional(),
    burstMs: beatDuration.optional(),
  }),
});
export const SequenceRecipeExportSchema = z.strictObject({
  schemaVersion: z.literal(1), kind: z.literal('sequence-recipe'), id, recipe: CastSequenceRecipeSchema,
});

const sound = z.strictObject({
  startHz: z.number().positive(), endHz: z.number().positive(), durationMs: duration.min(20), volume: fraction,
});
const markKinds = z.enum(['draw', 'heal', 'counter', 'grow', 'destroy']);
export const MatchAnimationsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  timing: z.record(z.enum(['combatContactMs', 'combatRecoveryMs', 'impactStaggerMs', 'maxImpactStaggerMs',
    'departureAfterContactMs', 'cardFlightMs', 'graveyardFlightMs', 'moveStaggerMs', 'tapMs', 'reflowMs', 'tokenAppearMs',
    'tokenStackPulseMs', 'tokenCeaseMs', 'statusPulseMs', 'floatingNumberMs', 'destroyDepartureMs',
    'paymentLeadMs', 'stackOutcomeHoldMs', 'targetRevealMs', 'connectionMs']), duration),
  palettes: z.record(palette, z.strictObject({ glow: hex, core: hex })),
  projectiles: z.record(id, projectile),
  bursts: z.record(id, burst),
  impactRecipes: z.record(id, ImpactRecipeSchema),
  damageByColor: z.partialRecord(palette, id),
  damageByCard: z.record(id, id),
  marks: z.record(id, mark),
  effectRecipes: z.record(markKinds, id),
  pulsePalettes: z.record(pulseTone.or(z.literal('default')), palette),
  feedbackRecipes: z.record(z.enum(['paid', 'resolved', 'countered', 'lost-target', 'prevented',
    'shuffle', 'reveal', 'search', 'reorder', 'arrival', 'hits', 'turn', 'combat-entry', 'mulligan']),
    piece.extend({ palette, emphasis: emphasis.optional() })),
  sounds: z.record(z.enum(['card', 'trigger', 'impact', 'chime', 'victory', 'defeat', 'draw']), sound),
  departureRecipes: z.record(id, DepartureRecipeSchema),
  sequenceRecipes: z.record(id, CastSequenceRecipeSchema),
}).superRefine((config, ctx) => {
  const reference = (library: Record<string, unknown>, name: string, path: string[]) => {
    if (!Object.prototype.hasOwnProperty.call(library, name)) ctx.addIssue({ code: 'custom', path, message: `Unknown entry "${name}".` });
  };
  for (const [name, recipe] of Object.entries(config.impactRecipes)) {
    reference(config.bursts, recipe.burst, ['impactRecipes', name, 'burst']);
    if (recipe.projectile) reference(config.projectiles, recipe.projectile, ['impactRecipes', name, 'projectile']);
    if (recipe.mark) reference(config.marks, recipe.mark, ['impactRecipes', name, 'mark']);
  }
  for (const name of ['standard', 'combat']) reference(config.impactRecipes, name, ['impactRecipes', name]);
  for (const key of ['damageByColor', 'damageByCard'] as const) {
    for (const [name, recipe] of Object.entries(config[key])) reference(config.impactRecipes, recipe, [key, name]);
  }
  for (const [kind, name] of Object.entries(config.effectRecipes)) reference(config.marks, name, ['effectRecipes', kind]);
  for (const [name, recipe] of Object.entries(config.sequenceRecipes)) {
    reference(config.impactRecipes, recipe.impact.recipe, ['sequenceRecipes', name, 'impact', 'recipe']);
  }
  reference(config.sequenceRecipes, 'cast-and-resolve', ['sequenceRecipes', 'cast-and-resolve']);
  const conditions = new Set<string>();
  for (const [name, { when }] of Object.entries(config.departureRecipes)) {
    const key = `${when.kind}:${when.cause}:${when.destination}`;
    if (conditions.has(key)) ctx.addIssue({ code: 'custom', path: ['departureRecipes', name, 'when'],
      message: 'Another departure recipe already matches this condition.' });
    conditions.add(key);
  }
});

export type AnimationPalette = z.infer<typeof palette>;
export type AnimationMark = z.infer<typeof mark>;
export type ImpactRecipe = z.infer<typeof ImpactRecipeSchema>;
export type DepartureRecipe = z.infer<typeof DepartureRecipeSchema>;
export type CastSequenceRecipe = z.infer<typeof CastSequenceRecipeSchema>;
