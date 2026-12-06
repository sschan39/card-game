import type { BoardFeedbackView } from '@card-game/protocol';
import type { AppliedGameEvent } from '@card-game/engine/types/game-event.types';
import type { GameRoom } from '@card-game/engine/types/game.room.types';

/** Select only public anchors and amounts. Never forward a pending choice, cost, or source object. */
export function projectBoardFeedback(events: readonly AppliedGameEvent[], before: GameRoom | undefined, after: GameRoom, viewerId: string): BoardFeedbackView[] {
  const feedback: BoardFeedbackView[] = [];
  const library = (kind: 'shuffle' | 'reveal' | 'search' | 'reorder', playerId: string) => {
    if (after.players[playerId]) feedback.push({ kind, target: { kind: 'zone', zone: 'deck', playerId }, amount: 1 });
  };
  for (const event of events) {
    if (event.eventId === 'MUTATION_APPLIED' && event.payload.mutation.type === 'SPEND_MANA') {
      const { playerId, cost } = event.payload.mutation;
      const amount = Object.values(cost).reduce((total, value) => total + value, 0);
      if (amount > 0 && after.players[playerId]) feedback.push({ kind: 'paid', amount, target: { kind: 'player', playerId } });
    } else if (event.eventId === 'LIBRARY_SHUFFLED') {
      library('shuffle', event.payload.playerId);
    } else if (event.eventId === 'OPENING_HAND_REDRAWN') {
      feedback.push({ kind: 'mulligan', amount: event.payload.count, target: { kind: 'zone', zone: 'deck', playerId: event.payload.playerId } });
    } else if (event.eventId === 'CARD_REVEALED') {
      const card = event.payload.revealedCard;
      const holder = Object.values(after.players).find(player => player.hand.some(item => item.uuid === card.uuid));
      if (holder) feedback.push({ kind: 'reveal', amount: 1, target: { kind: 'zone', zone: 'hand', playerId: holder.id } });
      else library('reveal', card.state.ownerId);
    } else if (event.eventId === 'CHOICE_REQUESTED' && event.payload.kind === 'search' && event.payload.playerId === viewerId) {
      library('search', viewerId);
    } else if (event.eventId === 'MUTATION_APPLIED' && event.payload.mutation.type === 'REORDER_LIBRARY' &&
      event.payload.mutation.playerId === viewerId) {
      library('reorder', viewerId);
    } else if (event.eventId === 'DAMAGE_PREVENTED') {
      const { recipient, amount } = event.payload;
      const visible = recipient.kind === 'player' ? !!after.players[recipient.playerId] :
        [before, after].some(room => room?.battlefield.some(card =>
          card.uuid === recipient.cardUuid && (card.state.zoneRevision ?? 0) === recipient.zoneRevision));
      if (amount > 0 && visible) feedback.push({ kind: 'prevented', amount, target: recipient });
    } else if (event.eventId === 'STACK_COUNTERED' || event.eventId === 'STACK_RESOLVED') {
      const object = event.payload.stackObj;
      if (!before?.stack.some(item => item.uuid === object.uuid)) continue;
      const effects = events.flatMap(result => result.eventId === 'STACK_ITEM_RESOLVED' &&
        result.payload.stackObj.uuid === object.uuid ? [result.payload] : []);
      const lost = object.fizzled || (effects.length > 0 && effects.every(effect => effect.skipped === 'illegal_targets'));
      feedback.push({
        kind: event.eventId === 'STACK_COUNTERED' || object.countered ? 'countered' : lost ? 'lost-target' : 'resolved',
        target: { kind: 'stack', stackUuid: object.uuid },
      });
    }
  }
  return feedback;
}
