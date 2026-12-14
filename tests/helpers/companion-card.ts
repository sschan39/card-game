import { v4 as uuid } from 'uuid';
import { parseCardDefinition } from '@library/card-parser';
import { createCardState } from '@rules/card-state';
import type { CardInstance } from '@shared/card.types';
import definitions from '../fixtures/catalog/cards.json';

/** Supporting actors stay fixed when another card's balance or availability changes. */
export function companionCard(id: keyof typeof definitions): CardInstance {
  const blueprint = parseCardDefinition(definitions[id]);
  return { uuid: uuid(), blueprint, state: createCardState(blueprint, '', '', 'library') };
}
