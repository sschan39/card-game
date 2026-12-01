import { io, type Socket } from 'socket.io-client';
import { AutoPassStatusSchema, PLAYTEST_SESSION_KEY, PROTOCOL_VERSION, PlaytestCredentialsSchema, isProtocolMessage,
  type ClientEvents, type PlayerView, type PlaytestCredentials, type ServerEvents } from '@card-game/protocol';
import { createGameLogEntry } from '../match/history/game-log-entry';
import { GAME_LOG_LIMIT, type GameLogEntry } from '../match/history/game-log-storage';
import { applyDeltaChanges } from '../../store/deltaReducer';
import { useGameStore } from '../../store/gameStore';

export function playtestRoomId(path: string) {
  return /^\/play\/test\/([0-9a-f-]{36})\/?$/i.exec(path)?.[1];
}

export function readPlaytest(roomId: string) {
  try {
    const access = PlaytestCredentialsSchema.parse(JSON.parse(sessionStorage.getItem(`${PLAYTEST_SESSION_KEY}:${roomId}`) ?? 'null'));
    return access.run.roomId === roomId ? access : null;
  } catch { return null; }
}

type Seat = 0 | 1;
type MatchSocket = Socket<ServerEvents, ClientEvents>;
type SeatHistory = { room: PlayerView; seq: number; log: GameLogEntry[] };
const emptyAutoPass = { enabled: false, passAt: null };

/** Keep a history from each seat's projected stream and show only the selected seat's view. */
export function connectPlaytest(access: PlaytestCredentials) {
  const roomId = access.run.roomId;
  const packet = { protocolVersion: PROTOCOL_VERSION, roomId };
  const sockets = access.seats.map(playtestToken => io({ autoConnect: false, forceNew: true,
    auth: { ...packet, playtestToken } })) as [MatchSocket, MatchSocket];
  const preferences: ReturnType<typeof useGameStore.getState>['autoPass'][] = [emptyAutoPass, emptyAutoPass];
  const paused = [false, false];
  let active: Seat = 0;
  let latestSeq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const clearTimer = () => { clearTimeout(timer); timer = undefined; };
  const recover = () => {
    if (disposed || timer) return;
    const current = sockets[active];
    useGameStore.setState({ roomSync: 'recovering' });
    timer = setTimeout(() => {
      timer = undefined;
      useGameStore.setState({ roomSync: 'sync-failed' });
    }, 5000);
    if (current.connected) current.emit('requestRoomSnapshot', packet);
    else current.connect();
  };

  const select = (seat: Seat) => {
    if (active === seat || disposed) return;
    active = seat;
    clearTimer();
    useGameStore.setState({ room: null, log: [], myPlayerId: null, roomSync: 'waiting', matchPaused: paused[seat], autoPass: preferences[seat], error: null });
    recover();
  };

  useGameStore.setState({ roomId, room: null, log: [], logOpen: false, lastSeq: 0, myPlayerId: null, roomSync: 'waiting', matchPaused: false, error: null, autoPass: emptyAutoPass });
  sockets.forEach((socket, seat) => {
    let view: SeatHistory | undefined;
    let observedSeq = 0;
    const selected = () => !disposed && active === seat;
    const resync = () => {
      if (selected()) recover();
      else socket.emit('requestRoomSnapshot', packet);
    };

    socket.on('roomSnapshot', data => {
      if (disposed || !isProtocolMessage(data) || data.room?.roomId !== roomId ||
          data.room.protocolVersion !== PROTOCOL_VERSION || !Number.isSafeInteger(data.seq)) return;
      const viewerId = seat === 0 ? data.room.player1Id : data.room.player2Id;
      if (!viewerId || data.room.viewerId !== viewerId || (view && view.room.viewerId !== viewerId)) return;
      if (data.seq < observedSeq || (selected() && data.seq < latestSeq)) {
        socket.emit('requestRoomSnapshot', packet);
        return;
      }

      observedSeq = data.seq;
      latestSeq = Math.max(latestSeq, data.seq);
      view = { room: data.room, seq: data.seq, log: view?.log ?? [] };
      if (!selected()) return;
      clearTimer();
      useGameStore.setState({ myPlayerId: viewerId, opponentConnected: data.opponentConnected, autoPass: preferences[seat] });
      useGameStore.getState().setRoom(data.room, data.seq, data.testContext, data.lobbyRps, view.log);
    });

    socket.on('stateDelta', delta => {
      if (disposed || !isProtocolMessage(delta) || delta.roomId !== roomId || !Number.isSafeInteger(delta.seq)) return;
      if (!view) { resync(); return; }
      if (delta.viewerId !== view.room.viewerId || delta.seq <= view.seq) return;
      observedSeq = Math.max(observedSeq, delta.seq);
      latestSeq = Math.max(latestSeq, delta.seq);
      if (delta.seq !== view.seq + 1) { resync(); return; }

      try {
        const state = useGameStore.getState();
        if (selected() && state.roomSync === 'live') {
          if (state.applyDelta(delta, false) !== 'applied') { resync(); return; }
          const { room, log } = useGameStore.getState();
          if (room) view = { room, seq: delta.seq, log };
        } else {
          const room = applyDeltaChanges(view.room, delta.changes);
          const entry = createGameLogEntry(view.room, room, delta);
          view = { room, seq: delta.seq, log: [...view.log, entry].slice(-GAME_LOG_LIMIT) };
        }
      } catch { resync(); }
    });
    socket.on('autoPassStatus', input => {
      const parsed = AutoPassStatusSchema.safeParse(input);
      if (!parsed.success || parsed.data.roomId !== roomId) return;
      const { enabled, passAt, serverTime, untilTurn } = parsed.data;
      preferences[seat] = { enabled, passAt: passAt === null ? null : Date.now() + Math.max(0, passAt - serverTime),
        ...(untilTurn === undefined ? {} : { untilTurn }) };
      if (selected()) useGameStore.setState({ autoPass: preferences[seat] });
    });
    socket.on('opponentPresence', input => {
      if (selected() && isProtocolMessage(input) && input.roomId === roomId) useGameStore.setState({ opponentConnected: input.connected });
    });
    socket.on('matchAccess', input => {
      if (disposed || !isProtocolMessage(input) || input.roomId !== roomId || typeof input.paused !== 'boolean') return;
      paused[seat] = input.paused;
      if (!selected()) return;
      useGameStore.setState({ matchPaused: input.paused });
      if (!input.paused && useGameStore.getState().roomSync !== 'live') {
        clearTimer();
        recover();
      }
    });
    socket.on('optionsForCard', input => {
      if (!selected() || !isProtocolMessage(input) || input.roomId !== roomId) return;
      const state = useGameStore.getState();
      if (state.roomSync === 'live' && state.pendingCard?.cardUuid === input.cardUuid && state.pendingCard?.zone === input.zone) state.showContextMenu(input.options);
    });
    socket.on('error', input => { if (selected() && isProtocolMessage(input)) useGameStore.getState().setError(input.message); });
    socket.on('disconnect', () => {
      preferences[seat] = emptyAutoPass;
      paused[seat] = false;
      if (!selected()) return;
      clearTimer();
      useGameStore.setState({ roomSync: 'offline', matchPaused: false, autoPass: emptyAutoPass });
    });
    socket.on('connect_error', error => {
      if (!selected()) return;
      clearTimer();
      useGameStore.setState({ roomSync: 'offline', error: error.message });
    });
    const ended = () => {
      if (disposed) return;
      try { sessionStorage.removeItem(`${PLAYTEST_SESSION_KEY}:${roomId}`); } catch { /* The revoked credentials cannot reconnect. */ }
      useGameStore.setState({ roomSync: 'offline', error: access.retained
        ? 'Room control ended. Return to Test Rooms to check whether you can resume.'
        : 'This playtest has ended. Return to Scenario Lab to start another.' });
      sockets.forEach(connection => connection.disconnect());
    };
    socket.on('roomDestroyed', ended);
    socket.on('sessionEnded', ended);
  });
  sockets.forEach(socket => socket.connect());
  return { sockets, recover, select, dispose: () => {
    disposed = true;
    clearTimer();
    sockets.forEach(socket => { socket.removeAllListeners(); socket.disconnect(); });
  } };
}
