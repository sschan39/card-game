import type { CardView } from '@card-game/protocol';
import { OPPONENT, SPELL, YOU, piece, previewRoom, type Density } from './preview-match';
import { createSample } from './sample-player';
import type { SampleSeat } from './stack-sample';

export const batchSamples = {
  wipe: 'Board wipe with waiting effects',
  library: 'Reveal, search, reorder, and shuffle',
  tokens: 'Create a group of tokens',
  mill: 'Mill a group of cards',
} as const;
export type BatchSample = keyof typeof batchSamples;

export function batchSample(density: Density, seat: SampleSeat, sample: BatchSample) {
  const initial = previewRoom(density, 'player');
  if (seat === 'opponent') {
    initial.viewerId = OPPONENT;
    initial.players[YOU].hand = [];
  }
  const owner = YOU;
  const zone = { kind: 'zone', zone: 'deck', playerId: owner } as const;
  const cardSet = initial.battlefield.filter(card => card.state.ownerId === YOU && card.cardTypes.includes('Creature'));
  const storyboard = createSample(initial);
  if (sample === 'wipe') {
    initial.stack[initial.stack.length - 1] = { ...initial.stack[initial.stack.length - 1],
      source: piece(['pursuit-of-purifying-fire', 'Purifying Fire', 'red'], 'Sorcery', owner, 'sample-wipe', 'stack'),
      description: 'Damage each creature', presentation: undefined, targets: [],
    };
    const victims = initial.battlefield.filter(card => card.cardTypes.includes('Creature'));
    storyboard.add(180, next => {
      const spell = next.stack.pop()!;
      next.players[owner].graveyard.push({ ...spell.source!, state: { ...spell.source!.state, zone: 'graveyard', zoneRevision: 1 } });
      next.battlefield = next.battlefield.filter(card => !card.cardTypes.includes('Creature'));
      for (const card of victims) next.players[card.state.ownerId].graveyard.push({ ...card, state: {
        ...card.state, zone: 'graveyard', zoneRevision: 1,
      } });
    }, { impacts: victims.map(card => ({ source: { kind: 'stack', stackUuid: SPELL },
      target: { kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 },
      amount: card.toughness, color: 'red', combat: false, beat: 0 })) });
  } else if (sample === 'library') {
    const shown = cardSet.slice(0, 3);
    storyboard.add(0, next => {
      const observation = { id: 'sample-reveal', turnNumber: next.turnNumber, count: shown.length, ordered: false,
        cards: shown.map(({ definitionId, name, cardTypes, rulesText, subTypes, uuid }) =>
          ({ definitionId, name, cardTypes, rulesText, subTypes, id: uuid })) };
      next.observations = { active: [observation], history: [observation] };
    }, { feedback: [{ kind: 'reveal', target: zone, amount: shown.length }] });
    if (seat === 'caster') {
      storyboard.add(750, () => {}, { feedback: [{ kind: 'search', target: zone, amount: 1 }] });
      storyboard.add(650, () => {}, { feedback: [{ kind: 'reorder', target: zone, amount: 1 }] });
    }
    storyboard.add(750, next => { if (next.observations) next.observations.active = []; },
      { feedback: [{ kind: 'shuffle', target: zone, amount: 1 }] });
  } else if (sample === 'tokens') {
    storyboard.add(0, next => {
      const tokens = Array.from({ length: 8 }, (_, index): CardView =>
        ({ ...piece(['token-angel-1-1', 'Angel', 'yellow'], 'Creature', owner, `sample-token-${index}`),
          isToken: true, power: 1, toughness: 1, basePower: 1, baseToughness: 1 }));
      next.battlefield.push(...tokens);
    });
  } else {
    const milled = Array.from({ length: 7 }, (_, index) => piece(['land-red', 'Bloodflame Peak', 'red'],
      'Land', owner, `sample-mill-${index}`, 'graveyard'));
    storyboard.add(0, next => {
      next.players[owner].deckCount -= milled.length;
      next.players[owner].graveyard.push(...milled);
    }, { cardMoves: milled.map(card => ({ from: { zone: 'library', playerId: owner },
      to: { zone: 'graveyard', playerId: owner }, cardUuid: card.uuid })) });
  }
  return storyboard;
}
