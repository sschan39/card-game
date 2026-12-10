import type { ActionPacket } from '@card-game/protocol/actions/action-packet';
import type { GameRoom } from '@card-game/engine/types/game.room.types';
import { decodeAbilityId } from './wire-identifiers';
import { decodeChoiceAnswer } from './choice-view';

/** Decode the option identifiers shared by browser and bot player views. */
export function decodeActionOptions(packet: ActionPacket, room: GameRoom, actor: string): ActionPacket['data'] {
  if (packet.actionId === 'activate_ability' || packet.actionId === 'tapForMana') return decodeAbilityId(room, actor, packet.data);
  if (packet.actionId === 'choose') return decodeChoiceAnswer(room, actor, packet.data);
  return packet.data;
}
