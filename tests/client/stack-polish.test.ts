import { describe, expect, it } from 'vitest';
import { CREATURE, OPPONENT, SPELL, YOU } from '../../apps/game-client/ui-lab/preview-match';
import { stackSample } from '../../apps/game-client/ui-lab/stack-sample';

describe('stack polish fixture', () => {
  it.each(['caster', 'opponent'] as const)('damages only the selected identical wolf from the %s seat', seat => {
    const { frames } = stackSample('crowded', seat, 'resolved', true);
    const spell = frames[0].view.stack.find(entry => entry.uuid === SPELL);
    const result = frames.at(-1)!;
    expect(spell?.targets).toEqual([{ targetType: 'permanent', cardUuid: 'other-wolf', zoneRevision: 0 }]);
    expect(result.view.battlefield.find(card => card.uuid === CREATURE)?.state.damageTaken).toBe(0);
    expect(result.view.battlefield.find(card => card.uuid === 'other-wolf')?.state.damageTaken).toBe(3);
    expect(result.view.players[seat === 'caster' ? OPPONENT : YOU].hand).toEqual([]);
  });

  it('consumes only the selected wolf’s shield and keeps damage out of the prevention frame', () => {
    const result = stackSample('crowded', 'caster', 'prevented', true).frames.at(-1)!;
    const original = result.view.battlefield.find(card => card.uuid === CREATURE);
    const selected = result.view.battlefield.find(card => card.uuid === 'other-wolf');
    expect(original?.effects).toEqual([{ kind: 'shield', duration: 'turn', amount: 4 }]);
    expect(selected?.effects).toEqual([{ kind: 'shield', duration: 'turn', amount: 1 }]);
    expect(selected?.state.damageTaken).toBe(0);
    expect(result.impacts).toBeUndefined();
    expect(result.feedback).toContainEqual({
      kind: 'prevented', amount: 3, target: { kind: 'permanent', cardUuid: 'other-wolf', zoneRevision: 0 },
    });
  });
});
