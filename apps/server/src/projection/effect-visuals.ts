import type { EffectVisualView } from '@card-game/protocol';
import { sameCardObject } from '@card-game/engine/shared/card-identity';
import type { CardInstance, ManaColor } from '@card-game/engine/types/card.types';
import type { AppliedGameEvent } from '@card-game/engine/types/game-event.types';
import type { GameRoom } from '@card-game/engine/types/game.room.types';
import { canSeeStackSource } from './reveal-policy';

function publicEffectColor(event: AppliedGameEvent, viewerId: string, rooms: readonly (GameRoom | undefined)[]): ManaColor | undefined {
  const cause = event.cause;
  const card = cause?.source?.card;
  if (cause?.kind !== 'effect' || !card) return;
  const colors = card.lastKnownCharacteristics?.colors ?? card.blueprint.colors;
  if (colors?.length !== 1) return;
  const visible = rooms.some(room => room && (
    room.battlefield.some(value => sameCardObject(value, card)) ||
    room.stack.some(object => object.uuid === cause.stackUuid && sameCardObject(object.source, card)
      && canSeeStackSource(room, viewerId, object))
  ));
  if (visible) return colors[0];
}

/** Rules events establish what happened. Color supplies the effect's visual accent. */
export function projectEffectVisual(event: AppliedGameEvent, before: GameRoom | undefined, after: GameRoom, viewerId: string): EffectVisualView | undefined {
  const targetPlayer = (playerId: string) => Object.prototype.hasOwnProperty.call(after.players, playerId)
    ? { kind: 'player' as const, playerId } : undefined;
  const targetPermanent = (card: CardInstance) => before?.battlefield.some(value => sameCardObject(value, card))
    || after.battlefield.some(value => sameCardObject(value, card))
    ? { kind: 'permanent' as const, cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 }
    : undefined;

  switch (event.eventId) {
    case 'MUTATION_APPLIED': {
      const { mutation } = event.payload;
      if (mutation.type !== 'MOVE_CARD' || mutation.from !== 'battlefield' || mutation.to !== 'graveyard' ||
        mutation.destructionRule === 'scorch' || mutation.kill?.reason === 'lethal' ||
        (mutation.reason !== 'destroy' && mutation.reason !== 'sacrifice')) return;
      const card = before?.battlefield.find(value => value.uuid === mutation.cardUuid &&
        (mutation.zoneRevision === undefined || (value.state.zoneRevision ?? 0) === mutation.zoneRevision));
      const target = card && targetPermanent(card);
      if (target) return { kind: 'departure', cause: mutation.reason, destination: 'graveyard', target };
      return;
    }
    case 'PERMANENT_LEFT': {
      const departure = event.payload.departure;
      if (departure?.destination !== 'graveyard' && departure?.destination !== 'exile') return;
      const target = targetPermanent(event.payload.card);
      if (target) return { kind: 'departure', cause: departure.cause, destination: departure.destination, target };
      return;
    }
    case 'CARD_DRAWN':
    case 'LIFE_GAINED': {
      const target = targetPlayer(event.payload.playerId);
      const color = publicEffectColor(event, viewerId, [before, after]);
      if (target && color) return { kind: event.eventId === 'CARD_DRAWN' ? 'draw' : 'heal', target, color };
      return;
    }
    case 'COUNTER_CHANGED':
    case 'CHARACTERISTICS_CHANGED':
    case 'PERMANENT_DESTROYED': {
      if (event.eventId === 'COUNTER_CHANGED' && event.payload.amount <= 0) return;
      if (event.eventId === 'CHARACTERISTICS_CHANGED') {
        const { before: previous, after: next } = event.payload;
        if (next.power <= previous.power && next.toughness <= previous.toughness) return;
      }
      const target = targetPermanent(event.payload.card);
      const color = publicEffectColor(event, viewerId, [before, after]);
      if (!target || !color) return;
      const kind = event.eventId === 'COUNTER_CHANGED' ? 'counter'
        : event.eventId === 'CHARACTERISTICS_CHANGED' ? 'grow' : 'destroy';
      return { kind, target, color };
    }
    default:
      return;
  }
}
