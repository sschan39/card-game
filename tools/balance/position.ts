import { createHash } from 'node:crypto';
import { choiceSourceOrderVisible } from '@card-game/engine/engine/captured-windows';
import { declarationPlayer } from '@card-game/engine/shared/turn-utils';
import type { PlayerView } from '@card-game/protocol';
import type { GameRoom } from '@card-game/engine/types/game.room.types';
import { buildPlayerView } from '../../apps/server/src/projection/view-builder';
import { optionId } from '../../apps/server/src/projection/choice-view';
import { players, type Seat } from './types';

export function sha256(data: string | Buffer) {
  return createHash('sha256').update(data).digest('hex');
}

export function actingSeat(room: GameRoom): Seat | undefined {
  const id = room.openingHands
    ? players.find(player => room.openingHands?.[player] !== 'kept')
    : room.pendingChoice?.playerId ?? (!room.stack.length ? declarationPlayer(room) : null) ?? room.priorityPlayerId;
  return id === players[0] ? 0 : id === players[1] ? 1 : undefined;
}

export function balanceView(room: GameRoom, id: string): PlayerView {
  const view = buildPlayerView(room, id);
  const choice = room.pendingChoice;
  const projected = view.pendingChoice;
  if (!choice || choice.kind === 'number' || !projected || projected.kind === 'waiting' ||
      projected.kind === 'number' || choiceSourceOrderVisible(room, choice)) return view;
  // Seeded experiments use a reproducible opaque order without revealing source order.
  const order = new Map(choice.options.map(option => [
    optionId(room, choice.id, id, option.id), sha256(JSON.stringify([room.roomId, choice.id, option.id])),
  ]));
  return {
    ...view, pendingChoice: {
      ...projected, options: [...projected.options].sort((a, b) => order.get(a.id)!.localeCompare(order.get(b.id)!)),
    },
  };
}
