import type { CardInstance } from '../types/card.types';
import type { GameRoom } from '../types/game.room.types';
import { CardCharacteristicService } from '../engine/card-characteristic-service';

/** Display identity survives removal, while the name follows the visible characteristics. */
export function battlefieldCardLabel(room: GameRoom, card: CardInstance, visibleName?: string): string {
  const live = visibleName === undefined || card.battlefieldNumber === undefined
    ? room.battlefield.find(candidate => candidate.uuid === card.uuid &&
      (candidate.state.zoneRevision ?? 0) === (card.state.zoneRevision ?? 0))
    : undefined;
  const name = visibleName ?? (live ? CardCharacteristicService.resolve(room, live).name
    : card.lastKnownCharacteristics?.name ?? card.blueprint.name);
  if (card.battlefieldNumber !== undefined) return `${name} #${card.battlefieldNumber}`;
  if (!live) return name;

  // A replay created before public numbering continues with its original room data.
  const peers = room.battlefield.filter(candidate => CardCharacteristicService.resolve(room, candidate).name === name);
  return peers.length > 1 ? `${name} #${peers.indexOf(live) + 1}` : name;
}
