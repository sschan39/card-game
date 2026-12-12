import type { CardInstance } from '../types/card.types';
import type { GameRoom } from '../types/game.room.types';
import { CardCharacteristicService } from '../engine/card-characteristic-service';

export function battlefieldCardName(room: GameRoom, card: CardInstance): string {
  const live = room.battlefield.find(candidate => candidate.uuid === card.uuid &&
    (candidate.state.zoneRevision ?? 0) === (card.state.zoneRevision ?? 0));
  return live ? CardCharacteristicService.resolve(room, live).name
    : card.lastKnownCharacteristics?.name ?? card.blueprint.name;
}

/** Display identity survives removal, while the name follows the visible characteristics. */
export function battlefieldCardLabel(room: GameRoom, card: CardInstance, visibleName?: string): string {
  const name = visibleName ?? battlefieldCardName(room, card);
  if (card.battlefieldNumber !== undefined) return `${name} #${card.battlefieldNumber}`;
  const live = room.battlefield.find(candidate => candidate.uuid === card.uuid &&
    (candidate.state.zoneRevision ?? 0) === (card.state.zoneRevision ?? 0));
  if (!live) return name;

  // A replay created before public numbering continues with its original room data.
  const peers = room.battlefield.filter(candidate => CardCharacteristicService.resolve(room, candidate).name === name);
  return peers.length > 1 ? `${name} #${peers.indexOf(live) + 1}` : name;
}
