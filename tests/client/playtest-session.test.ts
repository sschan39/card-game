/**
 * Behavioural coverage for the playtest client session (apps/game-client/features/playtest/session.ts).
 *
 * `socket.io-client` is replaced with two fake seats so both the selected and
 * the background connection can be driven without a live server. Timers are
 * faked for the 5-second snapshot-recovery window.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  function makeSocket() {
    const handlers = new Map<string, (data: any) => void>();
    const socket: any = {
      connected: false,
      handlers,
      on: vi.fn((event: string, handler: (data: any) => void) => {
        handlers.set(event, handler);
        return socket;
      }),
      emit: vi.fn(),
      connect: vi.fn(() => { socket.connected = true; }),
      disconnect: vi.fn(() => { socket.connected = false; }),
      removeAllListeners: vi.fn(() => { handlers.clear(); }),
    };
    return socket;
  }
  const sockets: any[] = [];
  const io = vi.fn(() => {
    const socket = makeSocket();
    sockets.push(socket);
    return socket;
  });
  return { sockets, io };
});

vi.mock('socket.io-client', () => ({ io: h.io }));

import {
  PLAYTEST_SESSION_KEY,
  PlaytestCredentialsSchema,
  newScenario,
  type PlaytestCredentials,
} from '@card-game/protocol';
import { connectPlaytest, readPlaytest } from '@client/features/playtest/session';
import { labRoomPath, resolveLabRoute } from '@client/ui-lab/routes';
import { useGameStore } from '@client/store/gameStore';
import { createTestRoom } from '../helpers/client-view-fixture';

const ROOM = '123e4567-e89b-42d3-a456-426614174000';
const SCENARIO = '223e4567-e89b-42d3-a456-426614174000';
const ACTOR = '323e4567-e89b-42d3-a456-426614174000';
const SEAT_A = '423e4567-e89b-42d3-a456-426614174000';
const SEAT_B = '523e4567-e89b-42d3-a456-426614174000';
const TOKEN = 'A'.repeat(43);
const OTHER_TOKEN = 'B'.repeat(43);

function credentials(overrides: Record<string, unknown> = {}): PlaytestCredentials {
  return PlaytestCredentialsSchema.parse({
    protocolVersion: 1,
    run: {
      roomId: ROOM,
      scenarioId: SCENARIO,
      revision: 1,
      snapshot: newScenario(),
      participants: [SEAT_A, SEAT_B],
      createdAt: 1,
      actorId: ACTOR,
    },
    editor: TOKEN,
    seats: [TOKEN, OTHER_TOKEN],
    ...overrides,
  });
}

function makeSession(overrides: Record<string, unknown> = {}) {
  return credentials(overrides);
}

function send(seat: number, event: string, data?: unknown) {
  const handler = h.sockets[seat]?.handlers.get(event);
  if (!handler) throw new Error(`No ${event} handler on seat ${seat}`);
  handler(data);
}

function view(roomId = ROOM) {
  return createTestRoom({ roomId });
}

function snapshot(seq = 1, roomId = ROOM) {
  return {
    protocolVersion: 1,
    room: view(roomId),
    seq,
    opponentConnected: true,
    testContext: undefined,
    lobbyRps: undefined,
  };
}

function delta(seq: number, roomId = ROOM) {
  const room = useGameStore.getState().room;
  return {
    protocolVersion: 1,
    roomId,
    viewerId: room?.viewerId ?? 'player1',
    seq,
    changes: [],
  } as any;
}

let storage: Map<string, string>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  storage = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
    clear: () => storage.clear(),
    key: () => null,
    length: 0,
  });
  h.sockets.length = 0;
  h.io.mockClear();
  useGameStore.getState().clearSession();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('playtest URL and stored credential helpers', () => {
  it('extracts a room id only from a valid playtest path', () => {
    expect(resolveLabRoute(labRoomPath(ROOM), '')).toEqual({ mode: 'play', roomId: ROOM });
    expect(resolveLabRoute(`/play/test/${ROOM}/`, '')).toEqual({ mode: 'play', roomId: ROOM });
    expect(resolveLabRoute(`/play/test/${ROOM}/extra`, '')).toBeUndefined();
    expect(resolveLabRoute('/lab/play/not-a-room', '')).toBeUndefined();
    expect(resolveLabRoute('/play/room', '')).toBeUndefined();
  });

  it('keeps both entry points and accepts only a room id as the preview return destination', () => {
    expect(resolveLabRoute('/play/test-rooms', '')).toEqual({ mode: 'play' });
    expect(resolveLabRoute('/lab/play', '')).toEqual({ mode: 'play' });
    expect(resolveLabRoute('/ui-lab/', '')).toEqual({ mode: 'preview' });
    expect(resolveLabRoute('/lab', `?room=${ROOM}`)).toEqual({ mode: 'preview', returnRoomId: ROOM });
    expect(resolveLabRoute('/lab', '?room=https://example.com')).toEqual({ mode: 'preview' });
  });

  it('reads a matching stored credential and rejects missing, malformed or mismatched entries', () => {
    expect(readPlaytest(ROOM)).toBeNull();
    storage.set(`${PLAYTEST_SESSION_KEY}:${ROOM}`, '{bad json');
    expect(readPlaytest(ROOM)).toBeNull();

    const access = makeSession();
    storage.set(`${PLAYTEST_SESSION_KEY}:${ROOM}`, JSON.stringify(access));
    expect(readPlaytest(ROOM)).toEqual(access);
    expect(readPlaytest(SEAT_A)).toBeNull();

    storage.set(`${PLAYTEST_SESSION_KEY}:${ROOM}`, JSON.stringify({ ...access, editor: 'short' }));
    expect(readPlaytest(ROOM)).toBeNull();

    const otherRun = { ...access, run: { ...access.run, roomId: SEAT_A } };
    storage.set(`${PLAYTEST_SESSION_KEY}:${ROOM}`, JSON.stringify(otherRun));
    expect(readPlaytest(ROOM)).toBeNull();
  });
});

describe('connectPlaytest bootstrap', () => {
  it('opens both seats, connects them and resets the visible session', () => {
    storage.set(`${PLAYTEST_SESSION_KEY}:${ROOM}`, JSON.stringify(makeSession()));
    useGameStore.setState({ lastSeq: 9, error: 'stale' });

    const connection = connectPlaytest(makeSession());

    expect(h.io).toHaveBeenCalledTimes(2);
    expect(h.io).toHaveBeenNthCalledWith(1, {
      autoConnect: false,
      forceNew: true,
      auth: { protocolVersion: 1, roomId: ROOM, playtestToken: TOKEN },
    });
    expect(h.io).toHaveBeenNthCalledWith(2, {
      autoConnect: false,
      forceNew: true,
      auth: { protocolVersion: 1, roomId: ROOM, playtestToken: OTHER_TOKEN },
    });
    expect(h.sockets[0].connect).toHaveBeenCalledTimes(1);
    expect(h.sockets[1].connect).toHaveBeenCalledTimes(1);

    const state = useGameStore.getState();
    expect(state.roomId).toBe(ROOM);
    expect(state.room).toBeNull();
    expect(state.lastSeq).toBe(0);
    expect(state.roomSync).toBe('waiting');
    expect(state.error).toBeNull();
    expect(state.autoPass).toEqual({ enabled: false, passAt: null });
    expect(connection.sockets).toEqual([h.sockets[0], h.sockets[1]]);
  });
});

describe('room snapshots', () => {
  it('applies the selected seat snapshot and updates the store identity', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(5));

    const state = useGameStore.getState();
    expect(state.room?.roomId).toBe(ROOM);
    expect(state.myPlayerId).toBe(state.room?.viewerId);
    expect(state.roomSync).toBe('live');
    expect(state.opponentConnected).toBe(true);
    expect(state.lastSeq).toBe(5);
  });

  it('requests a fresh snapshot when the incoming sequence is stale', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(5));
    send(0, 'roomSnapshot', snapshot(4));

    expect(h.sockets[0].emit).toHaveBeenCalledWith('requestRoomSnapshot', { protocolVersion: 1, roomId: ROOM });
    expect(useGameStore.getState().lastSeq).toBe(5);
  });

  it('ignores snapshots for the background seat, the wrong room or the wrong protocol', () => {
    connectPlaytest(makeSession());
    send(1, 'roomSnapshot', snapshot(1));
    send(0, 'roomSnapshot', { ...snapshot(1), protocolVersion: 2 });
    send(0, 'roomSnapshot', snapshot(1, SEAT_A));

    const state = useGameStore.getState();
    expect(state.room).toBeNull();
    expect(state.lastSeq).toBe(0);
  });
});

describe('seat selection and recovery', () => {
  it('switches the visible board to the other seat and reuses a connected socket', () => {
    const connection = connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(2));
    h.sockets[1].connected = true;

    connection.select(1);

    expect(h.sockets[1].emit).toHaveBeenCalledWith('requestRoomSnapshot', { protocolVersion: 1, roomId: ROOM });
    const state = useGameStore.getState();
    expect(state.roomSync).toBe('recovering');
    expect(state.room).toBeNull();
    expect(state.myPlayerId).toBeNull();

    vi.advanceTimersByTime(5000);
    expect(useGameStore.getState().roomSync).toBe('sync-failed');
  });

  it('connects a disconnected seat instead of emitting into it', () => {
    const connection = connectPlaytest(makeSession());
    h.sockets[1].connected = false;

    connection.select(1);

    expect(h.sockets[1].connect).toHaveBeenCalled();
    expect(h.sockets[1].emit).not.toHaveBeenCalled();
  });

  it('ignores a repeated selection and any selection after dispose', () => {
    const connection = connectPlaytest(makeSession());
    connection.select(0);
    expect(h.sockets[0].emit).not.toHaveBeenCalled();

    connection.dispose();
    connection.select(1);
    expect(useGameStore.getState().roomSync).toBe('waiting');
  });

  it('clears the recovery timeout when disposed', () => {
    const connection = connectPlaytest(makeSession());
    h.sockets[0].connected = true;
    connection.select(1);
    expect(useGameStore.getState().roomSync).toBe('recovering');

    connection.dispose();
    vi.advanceTimersByTime(5000);
    expect(useGameStore.getState().roomSync).toBe('recovering');
  });

  it('arms at most one recovery timer and ignores recovery after dispose', () => {
    const connection = connectPlaytest(makeSession());
    h.sockets[0].connected = true;
    connection.recover();
    connection.recover();
    expect(useGameStore.getState().roomSync).toBe('recovering');

    vi.advanceTimersByTime(5000);
    expect(useGameStore.getState().roomSync).toBe('sync-failed');

    connection.dispose();
    connection.recover();
    expect(useGameStore.getState().roomSync).toBe('sync-failed');
  });
});

describe('state deltas', () => {
  it('requests a snapshot for an early delta and applies ordered deltas once live', () => {
    connectPlaytest(makeSession());
    send(0, 'stateDelta', delta(1));
    expect(useGameStore.getState().roomSync).toBe('recovering');

    send(0, 'roomSnapshot', snapshot(1));
    send(0, 'stateDelta', delta(2));
    expect(useGameStore.getState().lastSeq).toBe(2);
    expect(useGameStore.getState().roomSync).toBe('live');
  });

  it('recovers from a sequence gap', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    send(0, 'stateDelta', delta(9));

    expect(useGameStore.getState().roomSync).toBe('recovering');
    expect(h.sockets[0].emit).toHaveBeenCalledWith('requestRoomSnapshot', { protocolVersion: 1, roomId: ROOM });
  });

  it('recovers when delta application throws', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    const original = useGameStore.getState().applyDelta;
    const spy = vi.spyOn(useGameStore.getState(), 'applyDelta').mockImplementation(() => {
      throw new Error('bad delta');
    });

    send(0, 'stateDelta', delta(2));

    expect(spy).toHaveBeenCalled();
    expect(useGameStore.getState().roomSync).toBe('recovering');
    useGameStore.setState({ applyDelta: original });
  });

  it('ignores background, wrong-room and wrong-protocol deltas', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    send(1, 'stateDelta', delta(2));
    send(0, 'stateDelta', delta(2, SEAT_A));
    send(0, 'stateDelta', { ...delta(2), protocolVersion: 2 });

    expect(useGameStore.getState().lastSeq).toBe(1);
    expect(useGameStore.getState().roomSync).toBe('live');
  });
});

describe('auto-pass, presence and access', () => {
  it('stores auto-pass status for the seat and offsets passAt by server time', () => {
    connectPlaytest(makeSession());
    send(0, 'autoPassStatus', {
      protocolVersion: 1, roomId: ROOM, enabled: true, passAt: 1500, serverTime: 1000, untilTurn: 4,
    });

    expect(useGameStore.getState().autoPass).toEqual({
      enabled: true,
      passAt: Date.now() + 500,
      untilTurn: 4,
    });
  });

  it('keeps auto-pass without an untilTurn and rejects malformed or foreign statuses', () => {
    connectPlaytest(makeSession());
    send(0, 'autoPassStatus', { protocolVersion: 1, roomId: ROOM, enabled: false, passAt: null, serverTime: 0 });
    expect(useGameStore.getState().autoPass).toEqual({ enabled: false, passAt: null });

    send(0, 'autoPassStatus', { protocolVersion: 1, roomId: SEAT_A, enabled: true, passAt: 1, serverTime: 0 });
    send(0, 'autoPassStatus', { protocolVersion: 1, roomId: ROOM, enabled: true });

    expect(useGameStore.getState().autoPass).toEqual({ enabled: false, passAt: null });
  });

  it('stores a background seat preference and restores it on selection', () => {
    const connection = connectPlaytest(makeSession());
    send(1, 'autoPassStatus', {
      protocolVersion: 1, roomId: ROOM, enabled: true, passAt: 2000, serverTime: 1000,
    });

    expect(useGameStore.getState().autoPass).toEqual({ enabled: false, passAt: null });
    connection.select(1);
    expect(useGameStore.getState().autoPass).toEqual({
      enabled: true,
      passAt: Date.now() + 1000,
    });
  });

  it('updates opponent presence only for the selected seat and a matching room', () => {
    connectPlaytest(makeSession());
    send(0, 'opponentPresence', { protocolVersion: 1, roomId: ROOM, connected: false });
    expect(useGameStore.getState().opponentConnected).toBe(false);

    send(1, 'opponentPresence', { protocolVersion: 1, roomId: ROOM, connected: true });
    send(0, 'opponentPresence', { protocolVersion: 1, roomId: SEAT_A, connected: true });
    expect(useGameStore.getState().opponentConnected).toBe(false);
  });

  it('tracks pause state, resumes recovery and restores paused seats on selection', () => {
    const connection = connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    send(0, 'matchAccess', { protocolVersion: 1, roomId: ROOM, paused: true });
    expect(useGameStore.getState().matchPaused).toBe(true);

    send(0, 'matchAccess', { protocolVersion: 1, roomId: ROOM, paused: false });
    expect(useGameStore.getState().matchPaused).toBe(false);

    send(1, 'matchAccess', { protocolVersion: 1, roomId: ROOM, paused: true });
    expect(useGameStore.getState().matchPaused).toBe(false);
    connection.select(1);
    expect(useGameStore.getState().matchPaused).toBe(true);

    send(0, 'matchAccess', { protocolVersion: 1, roomId: ROOM, paused: 'yes' });
    expect(useGameStore.getState().matchPaused).toBe(true);
  });

  it('recovers when an unpaused message arrives while the board is not live', () => {
    connectPlaytest(makeSession());
    send(0, 'matchAccess', { protocolVersion: 1, roomId: ROOM, paused: false });
    expect(useGameStore.getState().roomSync).toBe('recovering');
  });
});

describe('card options, errors and transport events', () => {
  it('opens the context menu only for the pending card and zone', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    useGameStore.getState().requestOptions(SEAT_A, 'hand');
    const options = [{ id: 'play', label: 'Play' }];
    send(0, 'optionsForCard', { protocolVersion: 1, roomId: ROOM, cardUuid: SEAT_A, zone: 'hand', options });

    expect(useGameStore.getState().contextMenu).toMatchObject({ cardUuid: SEAT_A, zone: 'hand', options });
    expect(useGameStore.getState().pendingCard).toBeNull();
  });

  it('ignores options for another card, background seat or wrong room', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    useGameStore.getState().requestOptions(SEAT_A, 'hand');
    send(0, 'optionsForCard', { protocolVersion: 1, roomId: ROOM, cardUuid: SEAT_B, zone: 'hand', options: [] });
    send(1, 'optionsForCard', { protocolVersion: 1, roomId: ROOM, cardUuid: SEAT_A, zone: 'hand', options: [] });
    send(0, 'optionsForCard', { protocolVersion: 1, roomId: SEAT_A, cardUuid: SEAT_A, zone: 'hand', options: [] });

    expect(useGameStore.getState().contextMenu).toBeNull();
  });

  it('surfaces an error from the selected seat only', () => {
    connectPlaytest(makeSession());
    send(0, 'error', { protocolVersion: 1, message: 'boom' });
    expect(useGameStore.getState().error).toBe('boom');

    send(1, 'error', { protocolVersion: 1, message: 'ignored' });
    expect(useGameStore.getState().error).toBe('boom');
  });

  it('marks the board offline when the selected socket disconnects', () => {
    connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    send(0, 'disconnect');

    const state = useGameStore.getState();
    expect(state.roomSync).toBe('offline');
    expect(state.matchPaused).toBe(false);
    expect(state.autoPass).toEqual({ enabled: false, passAt: null });
  });

  it('resets the background seat preferences on disconnect without touching the board', () => {
    const connection = connectPlaytest(makeSession());
    send(0, 'roomSnapshot', snapshot(1));
    send(1, 'autoPassStatus', { protocolVersion: 1, roomId: ROOM, enabled: true, passAt: 1, serverTime: 0 });
    send(1, 'disconnect');
    connection.select(1);

    expect(useGameStore.getState().autoPass).toEqual({ enabled: false, passAt: null });
  });

  it('reports a selected-seat connection error with the transport message', () => {
    connectPlaytest(makeSession());
    send(0, 'connect_error', new Error('offline'));
    expect(useGameStore.getState().roomSync).toBe('offline');
    expect(useGameStore.getState().error).toBe('offline');

    send(1, 'connect_error', new Error('ignored'));
    expect(useGameStore.getState().error).toBe('offline');
  });
});

describe('session teardown', () => {
  it('ends a retained session with the room-control message and disconnects both seats', () => {
    storage.set(`${PLAYTEST_SESSION_KEY}:${ROOM}`, JSON.stringify(makeSession({ retained: true })));
    connectPlaytest(makeSession({ retained: true }));
    send(0, 'roomDestroyed');

    expect(storage.has(`${PLAYTEST_SESSION_KEY}:${ROOM}`)).toBe(false);
    expect(useGameStore.getState().roomSync).toBe('offline');
    expect(useGameStore.getState().error).toContain('Room control ended');
    expect(h.sockets[0].disconnect).toHaveBeenCalled();
    expect(h.sockets[1].disconnect).toHaveBeenCalled();
  });

  it('ends a normal session with the scenario-lab message on either event', () => {
    connectPlaytest(makeSession());
    send(1, 'sessionEnded');

    expect(useGameStore.getState().error).toContain('This playtest has ended');
  });

  it('removes handlers and disconnects every seat on dispose', () => {
    const connection = connectPlaytest(makeSession());
    connection.dispose();

    expect(h.sockets[0].removeAllListeners).toHaveBeenCalled();
    expect(h.sockets[1].removeAllListeners).toHaveBeenCalled();
    expect(h.sockets[0].disconnect).toHaveBeenCalled();
    expect(h.sockets[1].disconnect).toHaveBeenCalled();
    expect(useGameStore.getState().roomSync).toBe('waiting');
  });

  it('ignores an end event delivered after dispose', () => {
    const connection = connectPlaytest(makeSession());
    const lateEnd = h.sockets[0].handlers.get('sessionEnded')!;
    connection.dispose();
    useGameStore.setState({ roomSync: 'waiting', error: null });

    lateEnd();

    expect(useGameStore.getState().roomSync).toBe('waiting');
    expect(useGameStore.getState().error).toBeNull();
  });
});

