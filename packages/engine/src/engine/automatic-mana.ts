import { planManaActivation } from './action-costs';
import type { ActionData } from './action-registry';
import { CardCharacteristicService } from './card-characteristic-service';
import { gameReducer } from './game-reducer';
import { manaAbilities, manaOutput } from './mana-abilities';
import { ManaPool } from './mana-pool';
import type { CardInstance, ManaCost } from '../types/card.types';
import type { ManaSubstitution } from '../types/continuous-effect.types';
import type { GameRoom, PlayerId } from '../types/game.room.types';

export const MANA_SEARCH_LIMIT = 'Could not find a payment automatically. Tap your mana sources first.';

/** Plan ordinary tap-only mana activations without committing game state. */
export function planAutomaticMana(
  room: GameRoom, playerId: PlayerId, source: CardInstance, cost: ManaCost,
  substitution?: ManaSubstitution, preserveSource = false,
): { activations: ActionData[]; working: GameRoom } | { reason: string } {
  const pool = room.players[playerId].mana;
  if (ManaPool.canPay(pool, cost, substitution)) return { activations: [], working: room };

  const upperBound = { ...pool };
  const sources = room.battlefield.flatMap(card => {
    if (card.state.isTapped || (preserveSource && card.uuid === source.uuid) ||
        CardCharacteristicService.resolveController(room, card) !== playerId) return [];
    const options = manaAbilities(card, room).flatMap(({ ability, abilityIndex }) => {
      // Leave sacrifices, other costs and color choices with side effects to the player.
      const { tap, mana, ...otherCosts } = ability.cost;
      if (!tap || Object.values(mana ?? {}).some(Boolean) || Object.values(otherCosts).some(Boolean) ||
          ability.numericDeclarations?.length || ability.alternativeCosts || ability.additionalCost) return [];
      const output = manaOutput(ability);
      return (output?.colors ?? []).flatMap(manaColor => {
        if (!cost.generic && !cost[manaColor] && manaColor !== substitution?.from) return [];
        const data = { cardUuid: card.uuid, abilityId: ability.id, abilityIndex, manaColor };
        if (!planManaActivation(room, playerId, data, source.uuid).success) return [];
        upperBound[manaColor] += output!.amount;
        return [data];
      });
    });
    return options.length ? [options] : [];
  });

  const shortfall = () => ({ reason: 'Need ' + ManaPool.describeShortfall(pool, cost, substitution) });
  if (!ManaPool.canPay(upperBound, cost, substitution)) return shortfall();

  let remaining = 512;
  function search(working: GameRoom, start: number, activations: ActionData[]): { activations: ActionData[]; working: GameRoom } | undefined {
    if (ManaPool.canPay(working.players[playerId].mana, cost, substitution)) return { activations, working };
    for (let index = start; index < sources.length; index++) {
      for (const data of sources[index]) {
        if (!cost.generic && !substitution && working.players[playerId].mana[data.manaColor] >= (cost[data.manaColor] ?? 0)) continue;
        if (remaining-- <= 0) return;
        const plan = planManaActivation(working, playerId, data, source.uuid);
        if (!plan.success) continue;
        const result = search(plan.mutations.reduce(gameReducer, working), index + 1, [...activations, data]);
        if (result) return result;
      }
    }
  }

  return search(room, 0, []) ?? (remaining < 0 ? { reason: MANA_SEARCH_LIMIT } : shortfall());
}
