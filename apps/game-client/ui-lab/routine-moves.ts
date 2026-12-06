import { PROTOCOL_VERSION, type CardMoveView, type CardView, type MoveZone, type ViewDelta } from '@card-game/protocol';
import { useGameStore } from '../store/gameStore';
import { OPPONENT, YOU, piece, previewRoom, showPreviewRoom, type Density } from './preview-match';

export const routineMoves = {
  'draw-two': { label: 'Draw two', from: 'library', to: 'hand' },
  'play-land': { label: 'Play a land', from: 'hand', to: 'battlefield' },
  'tap': { label: 'Tap a land', from: 'battlefield', to: 'battlefield' },
  'untap': { label: 'Untap a land', from: 'battlefield', to: 'battlefield' },
  'cast': { label: 'Cast a creature', from: 'hand', to: 'stack' },
  'enter': { label: 'Resolve a creature', from: 'stack', to: 'battlefield' },
  'discard': { label: 'Discard', from: 'hand', to: 'graveyard' },
  'die': { label: 'Creature dies', from: 'battlefield', to: 'graveyard' },
  'return': { label: 'Return to hand', from: 'battlefield', to: 'hand' },
  'exile': { label: 'Exile', from: 'battlefield', to: 'exile' },
  'revive': { label: 'Return from graveyard', from: 'graveyard', to: 'battlefield' },
  'control': { label: 'Change controller', from: 'battlefield', to: 'battlefield' },
} as const satisfies Record<string, { label: string; from: MoveZone; to: MoveZone }>;
export type RoutineMove = keyof typeof routineMoves;
export type RoutineSeat = 'you' | 'opponent';

export function routineScenario(move: RoutineMove, side: RoutineSeat, density: Density) {
  const { from, to } = routineMoves[move];
  const before = previewRoom(density, 'player');
  before.stack = [];
  const after = structuredClone(before);
  const actor = side === 'you' ? YOU : OPPONENT;
  const recipient = move === 'control' ? actor === YOU ? OPPONENT : YOU : actor;
  const isLand = move === 'play-land' || move === 'tap' || move === 'untap';
  const cards = move === 'draw-two' ? ['routine-a', 'routine-b'] : ['routine-a'];
  const card = (id: string, zone: MoveZone, player: string, revision: number, isTapped: boolean): CardView => {
    const value = isLand
      ? piece(['land-red', 'Bloodflame Peak', 'red'], 'Land', actor, id, zone)
      : piece(id === 'routine-b' ? ['ignition-wolf', 'Ignition Wolf', 'red'] : ['red-wolf', 'Red Wolf', 'red'],
        'Creature', actor, id, zone);
    return { ...value, state: { ...value.state, controllerId: player, zoneRevision: revision, isTapped } };
  };
  const add = (view: typeof before, value: CardView, zone: MoveZone, id: string) => {
    const player = view.players[id];
    switch (zone) {
      case 'library': player.deckCount++; break;
      case 'hand':
        player.handCount++;
        if (id === view.viewerId) player.hand.push(value);
        break;
      case 'battlefield': view.battlefield.push(value); break;
      case 'stack':
        view.stack.push({ uuid: 'routine-spell', controllerId: id, type: 'spell', source: value, description: value.name });
        break;
      case 'graveyard': player.graveyard.push(value); break;
      case 'exile': player.exile.push(value); break;
    }
  };
  for (const id of cards) {
    add(before, card(id, from, actor, 0, move === 'untap'), from, actor);
    add(after, card(id, to, recipient, from === to ? 0 : 1, move === 'tap'), to, recipient);
  }

  const visible = (zone: MoveZone) => zone !== 'library' && (zone !== 'hand' || actor === YOU);
  const route = {
    from: { zone: from, playerId: actor },
    to: { zone: to, playerId: recipient },
  };
  const hints: CardMoveView[] = visible(from) && visible(to) ? []
    : visible(from) || visible(to) ? cards.map(cardUuid => ({ ...route, cardUuid }))
      : [{ ...route, count: cards.length }];
  const changes: ViewDelta['changes'] = [
    { op: 'update', path: 'players', value: after.players },
    { op: 'update', path: 'battlefield', value: after.battlefield },
    { op: 'update', path: 'stack', value: after.stack },
  ];
  return { before, changes, hints };
}

export function loadRoutineMove(move: RoutineMove, side: RoutineSeat, density: Density) {
  showPreviewRoom(routineScenario(move, side, density).before);
}

export function playRoutineMove(move: RoutineMove, side: RoutineSeat, density: Density) {
  const { room, lastSeq, applyDelta } = useGameStore.getState();
  if (!room) return;
  const { before, changes, hints } = routineScenario(move, side, density);
  if (room.roomId !== before.roomId) return;
  applyDelta({ protocolVersion: PROTOCOL_VERSION, roomId: room.roomId, viewerId: room.viewerId,
    seq: lastSeq + 1, timestamp: Date.now(), changes, cardMoves: hints }, false);
}
