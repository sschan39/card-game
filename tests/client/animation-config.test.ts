import { afterEach, describe, expect, it, vi } from 'vitest';
import shipped from '@client/config/animations.json';

const SETTINGS = '@client/config/animations.json';

afterEach(() => {
  vi.doUnmock(SETTINGS);
  vi.resetModules();
});

describe('match animation settings', () => {
  it('chooses the showcase recipe for Broken Fireball and applies timing overrides per recipe', async () => {
    const { impactParts, resolveImpactRecipe, animationLibrary } = await import('@client/config/animations');
    expect(impactParts('red', 'broken-fireball')).toMatchObject({
      projectile: { shape: 'solar-comet', durationMs: 650 },
      burst: { shape: 'solar-impact', durationMs: 1080 },
    });
    const retimed = resolveImpactRecipe({
      ...animationLibrary.impactRecipes.inferno, timing: { projectileMs: 810, burstMs: 680 },
    }, 'red');
    expect(retimed.projectile?.durationMs).toBe(810);
    expect(retimed.burst.durationMs).toBe(680);
    expect(impactParts('red', 'another-card').burst).toEqual(shipped.bursts.embers);
    expect(shipped.projectiles['solar-comet'].durationMs).toBe(650);
  });

  it('combines reusable pieces for one card and keeps fallbacks for other sources and combat', async () => {
    const recipe = { description: 'Flame flight and a frost finish', projectile: 'fireball', burst: 'frost', mark: 'crystal', palette: 'blue' };
    vi.doMock(SETTINGS, () => ({ default: {
      ...shipped,
      impactRecipes: { ...shipped.impactRecipes, 'frost-comet': recipe, 'test-red-fallback': {
        description: 'Color-based ember burst', burst: 'embers',
      } },
      damageByColor: { ...shipped.damageByColor, red: 'test-red-fallback' },
      damageByCard: { 'broken-fireball': 'frost-comet' },
      effectRecipes: { ...shipped.effectRecipes, grow: 'crystal' },
    } }));
    const { impactParts, effectMark } = await import('@client/config/animations');
    expect(impactParts('red', 'broken-fireball')).toEqual({
      projectile: shipped.projectiles.fireball, burst: shipped.bursts.frost,
      mark: shipped.marks.crystal, palette: 'blue',
    });
    expect(impactParts('red', 'another-card').burst).toEqual(shipped.bursts.embers);
    expect(impactParts('combat', 'broken-fireball')).toEqual(impactParts('combat'));
    expect(impactParts('neutral', 'constructor')).toEqual(impactParts('neutral'));
    expect(effectMark('grow')).toBe(effectMark('counter'));
  });

  it('reports the location of a misspelled piece in an impact recipe', async () => {
    vi.doMock(SETTINGS, () => ({ default: {
      ...shipped,
      impactRecipes: { ...shipped.impactRecipes, fire: { ...shipped.impactRecipes.fire, burst: 'emebrs' } },
    } }));
    await expect(import('@client/config/animations')).rejects.toThrow('impactRecipes.fire.burst');
  });

  it('rejects out-of-order keyframes before playback', async () => {
    vi.doMock(SETTINGS, () => ({ default: {
      ...shipped,
      marks: { ...shipped.marks, ripple: { ...shipped.marks.ripple,
        frames: [...shipped.marks.ripple.frames].reverse() } },
    } }));
    await expect(import('@client/config/animations')).rejects.toThrow('marks.ripple.frames');
  });

  it('selects Scorch only for the configured destination and validates exported tracks', async () => {
    const { departureRecipeFor } = await import('@client/config/animations');
    const { DepartureRecipeExportSchema, MatchAnimationsSchema } = await import('@client/config/animation-schema');
    const event = { kind: 'departure', cause: 'scorch', destination: 'graveyard' } as const;
    const chosen = departureRecipeFor(event)!;
    expect(chosen.id).toBe('scorch-death');
    expect(departureRecipeFor({ ...event, destination: 'exile' })).toBeUndefined();
    const packet = { schemaVersion: 1, kind: 'departure-recipe', ...chosen };
    expect(DepartureRecipeExportSchema.safeParse(packet).success).toBe(true);
    const invalid = DepartureRecipeExportSchema.safeParse({ ...packet,
      recipe: { ...chosen.recipe, tracks: [{ piece: 'embers', count: 500, atMs: 0, durationMs: 50 }] },
    });
    expect(invalid.error?.issues[0].path).toEqual(['recipe', 'tracks', 0, 'count']);
    const conflicting = MatchAnimationsSchema.safeParse({
      ...shipped, departureRecipes: { ...shipped.departureRecipes, copy: chosen.recipe },
    });
    expect(conflicting.error?.issues[0].path).toEqual(['departureRecipes', 'copy', 'when']);
  });
});
