import type { CardMoveView, MovePlaceView } from '@card-game/protocol';
import type { GameRoom } from '@card-game/engine/types/game.room.types';
import type { CardInstance } from '@card-game/engine/types/card.types';
import type { AppliedGameEvent } from '@card-game/engine/types/game-event.types';

function locations(room: GameRoom) {
  const result = new Map<string, MovePlaceView>();
  const add = (cards: readonly CardInstance[], zone: MovePlaceView['zone'], playerId: string) => {
    for (const card of cards) if (!card.isToken) result.set(card.uuid, { zone, playerId });
  };
  for (const [id, player] of Object.entries(room.players)) {
    add(player.deck, 'library', id);
    add(player.hand, 'hand', id);
    add(player.graveyard, 'graveyard', id);
    add(player.exile ?? [], 'exile', id);
  }
  for (const card of room.battlefield) add([card], 'battlefield', card.state.controllerId);
  for (const object of room.stack) if (object.type === 'spell') add([object.source], 'stack', object.controllerId);
  return result;
}

/** Compare committed endpoints so a card that passes through several zones in one update has one flight. */
export function projectCardMoves(before: GameRoom | undefined, after: GameRoom, viewerId: string, events: readonly AppliedGameEvent[] = []): CardMoveView[] {
  if (before?.status !== 'playing' || !after.players[viewerId] ||
    before.players === after.players && before.battlefield === after.battlefield && before.stack === after.stack) return [];
  const visible = (place: MovePlaceView) => place.zone !== 'library' && (place.zone !== 'hand' || place.playerId === viewerId);
  const previous = locations(before);
  const anonymous = new Map<string, Extract<CardMoveView, { count: number }>>();
  const hints: CardMoveView[] = [];
  const ordered = new Map<string, number>();
  for (const event of events) if (event.eventId === 'CARD_MOVED' && !ordered.has(event.payload.cardUuid)) {
    ordered.set(event.payload.cardUuid, ordered.size);
  }

  const destinations = [...locations(after)].sort(([a], [b]) =>
    (ordered.get(a) ?? ordered.size) - (ordered.get(b) ?? ordered.size));
  for (const [uuid, to] of destinations) {
    const from = previous.get(uuid);
    if (!from || from.zone === to.zone && from.playerId === to.playerId) continue;
    const sourceVisible = visible(from);
    const destinationVisible = visible(to);
    if (sourceVisible && destinationVisible && (ordered.size < 2 || !ordered.has(uuid))) continue;
    if (sourceVisible || destinationVisible) hints.push({ from, to, cardUuid: uuid });
    else {
      const key = JSON.stringify([from, to]);
      const movement = anonymous.get(key);
      if (movement) movement.count++;
      else anonymous.set(key, { from, to, count: 1 });
    }
  }
  return [...hints, ...anonymous.values()];
}
