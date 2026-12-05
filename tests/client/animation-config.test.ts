import { afterEach, describe, expect, it, vi } from 'vitest';
import shipped from '@client/config/animations.json';

const SETTINGS = '@client/config/animations.json';

afterEach(() => {
  vi.doUnmock(SETTINGS);
  vi.resetModules();
});

describe('match animation settings', () => {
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
});
