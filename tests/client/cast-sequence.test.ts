import { describe, expect, it } from 'vitest';
import { animationLibrary, PlayableSequenceExportSchema } from '@client/config/animations';
import { castPreview, compileCastSequence, sceneAt } from '@client/ui-lab/cast-sequence';
import { OPPONENT, SPELL, YOU } from '@client/ui-lab/preview-match';

const recipe = animationLibrary.sequenceRecipes['cast-and-resolve'];

describe('cast sequence preview', () => {
  it('uses one clock for scene changes, travel, impact and arrival', () => {
    const edited = { ...recipe, castMs: 500, impact: { ...recipe.impact, projectileMs: 800 } };
    const resolved = compileCastSequence(edited, 'resolved');
    expect(resolved.targetAt - resolved.castAt).toBe(500);
    expect(resolved.contactAt - resolved.branchAt).toBe(800);
    expect(sceneAt(resolved, resolved.contactAt - 1).scene).toBe('resolve');
    expect(sceneAt(resolved, resolved.contactAt).scene).toBe('contact');
    expect(sceneAt(resolved, resolved.resultAt).scene).toBe('result');

    const interrupted = compileCastSequence(edited, 'countered');
    expect(interrupted.contactAt - interrupted.branchAt).toBe(edited.counterMs);
    expect(interrupted.scenes.map(scene => scene.scene)).toContain('reply');
    expect(interrupted.scenes.map(scene => scene.scene)).not.toContain('resolve');
  });

  it.each(['caster', 'opponent'] as const)('reconstructs both results for the %s and keeps the other hand private', seat => {
    const resolved = castPreview('crowded', 'player', seat, 'resolved');
    const interrupted = castPreview('crowded', 'player', seat, 'countered');
    const initial = interrupted.view('ready');
    const other = seat === 'caster' ? OPPONENT : YOU;
    expect(initial.players[other].hand).toEqual([]);
    expect(initial.players[other].handCount).toBeGreaterThan(5);
    expect(resolved.view('resolve').players[OPPONENT].life).toBe(20);
    expect(resolved.view('contact').players[OPPONENT].life).toBe(17);
    expect(interrupted.view('contact').stack.find(entry => entry.uuid === SPELL)?.countered).toBe(true);
    expect(interrupted.view('result').players[OPPONENT].life).toBe(20);
    expect(interrupted.view('result').players[YOU].graveyard[0].definitionId).toBe('broken-fireball');
    expect(interrupted.view('result').players[OPPONENT].graveyard[0].definitionId).toBe('aralarias-interception');
  });

  it('round-trips a retimed recipe and rejects invalid playback settings', () => {
    const packet = { schemaVersion: 1, kind: 'sequence-recipe', id: 'slow-cast', recipe: { ...recipe, castMs: 630 } };
    expect(PlayableSequenceExportSchema.parse(JSON.parse(JSON.stringify(packet)))).toEqual(packet);
    expect(PlayableSequenceExportSchema.safeParse({ ...packet, recipe: { ...packet.recipe, castMs: 0 } }).success).toBe(false);
    expect(PlayableSequenceExportSchema.safeParse({ ...packet, schemaVersion: 2 }).success).toBe(false);
    expect(PlayableSequenceExportSchema.safeParse({ ...packet,
      recipe: { ...packet.recipe, impact: { recipe: 'missing' } },
    }).error?.issues[0].path).toEqual(['recipe', 'impact', 'recipe']);
  });
});
