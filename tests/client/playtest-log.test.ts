import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newScenario, type PlaytestCredentials, type ViewDelta } from '@card-game/protocol';
import { connectPlaytest } from '@client/features/playtest/session';
import { useGameStore } from '@client/store/gameStore';
import { createTestRoom } from '../helpers/client-view-fixture';

class SeatSocket {
  connected = false;
  readonly emit = vi.fn();
  private readonly handlers = new Map<string, (packet: unknown) => void>();

  on(event: string, listener: (packet: unknown) => void) { this.handlers.set(event, listener); }
  connect() { this.connected = true; }
  disconnect() { this.connected = false; }
  removeAllListeners() { this.handlers.clear(); }
  receive(event: string, packet: unknown) { this.handlers.get(event)?.(packet); }
}

const sockets: SeatSocket[] = [];
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = new SeatSocket();
    sockets.push(socket);
    return socket;
  },
}));

const version = { protocolVersion: 1 as const };
const roomId = 'lab-room';
const players = ['player1', 'player2'] as const;
const access: PlaytestCredentials = {
  ...version, editor: 'editor-token', seats: ['seat-a-token', 'seat-b-token'],
  run: { roomId, scenarioId: 'scenario', revision: 1, snapshot: newScenario(),
    participants: null, createdAt: 0, actorId: 'operator' },
};

let connection: ReturnType<typeof connectPlaytest>;
const visible = useGameStore.getState;
const summaries = () => visible().log.map(entry => entry.summary);

function snapshot(seat: 0 | 1, seq: number, viewerId = players[seat]) {
  sockets[seat].receive('roomSnapshot', { ...version, seq, room: createTestRoom({ roomId }, viewerId) });
}
function delta(seat: 0 | 1, seq: number, changes: ViewDelta['changes'], viewerId = players[seat]) {
  sockets[seat].receive('stateDelta', { ...version, roomId, seq, viewerId, timestamp: 0, changes } satisfies ViewDelta);
}

beforeEach(() => {
  sockets.length = 0;
  useGameStore.setState(useGameStore.getInitialState(), true);
  connection = connectPlaytest(access);
});
afterEach(() => connection.dispose());

it('keeps both log histories current and shows only the selected seat’s entries', () => {
  snapshot(0, 0);
  snapshot(1, 0);
  useGameStore.setState({ logOpen: true });
  const life = { op: 'update', path: 'players.player1.life', value: 19 } as const;
  delta(0, 1, [life]);
  expect(summaries()).toEqual(['Your life: 19']);

  delta(1, 1, [life, { op: 'update', path: 'pendingChoice', value: {
    id: 'choice-b', kind: 'options', playerId: 'player2', prompt: 'Choose a private card', options: [],
  } }]);
  expect(visible().room?.viewerId).toBe('player1');
  expect(summaries()).toEqual(['Your life: 19']);

  connection.select(1);
  expect(visible().log).toEqual([]);
  expect(visible().logOpen).toBe(true);
  snapshot(1, 1);
  expect(summaries()).toEqual(['Choice: Choose a private card · Opponent life: 19']);
  delta(1, 1, [life]);
  expect(visible().log).toHaveLength(1);

  delta(0, 2, [{ op: 'update', path: 'players.player1.life', value: 18 }]);
  connection.select(0);
  snapshot(0, 1);
  expect(visible().room).toBeNull();
  snapshot(0, 2);
  expect(visible().room?.viewerId).toBe('player1');
  expect(summaries()).toEqual(['Your life: 19', 'Your life: 18']);
});

it('resyncs a background gap and ignores packets for the wrong seat', () => {
  snapshot(0, 0);
  snapshot(1, 0);
  delta(1, 1, [], 'player1');
  expect(sockets[1].emit).not.toHaveBeenCalled();

  delta(1, 2, []);
  expect(sockets[1].emit).toHaveBeenCalledWith('requestRoomSnapshot', { ...version, roomId });
  expect(visible().roomSync).toBe('live');
  snapshot(1, 2);
  delta(1, 3, [{ op: 'update', path: 'players.player2.life', value: 17 }]);

  connection.select(1);
  snapshot(1, 3, 'player1');
  expect(visible().room).toBeNull();
  snapshot(1, 3);
  expect(visible().log.map(entry => [entry.seq, entry.summary])).toEqual([[3, 'Your life: 17']]);
});
