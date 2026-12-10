import { useEffect, useRef, useState } from 'react';
import type { SavedDeck } from '@card-game/protocol';
import { openAccountMenu } from '@card-game/ui';
import socket, { connectWithSession } from '../../socket';
import { lobbyBlockReason } from './lobby-readiness';
import { useAuthStore } from '../account/auth-state';
import { loadSavedDecks } from './decks';
import { useGameActions } from '../../hooks/useGameActions';
import { useGameStore } from '../../store/gameStore';
import { setStoredRoomId } from '../../session';
import { consumeDeckHandoff, ownedHandoffDeck, readDeckHandoff, type DeckHandoff } from './deck-handoff';
import LobbyDeckPicker from './LobbyDeckPicker';

export default function StartScreen({ decksUrl, leaving = false, accountHasRoom = false, recoverableRoomId }: {
  decksUrl?: string; leaving?: boolean; accountHasRoom?: boolean; recoverableRoomId?: string;
} = {}) {
  const { createRoom, createPracticeRoom, joinRoom } = useGameActions();
  const roomId = useGameStore((s) => s.roomId);
  const [joinId, setJoinId] = useState('');
  const session = useAuthStore(state => state.session);
  const authBusy = useAuthStore(state => state.busy);
  const [connected, setConnected] = useState(!!socket.connected);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [decks, setDecks] = useState<SavedDeck[]>([]), [deckId, setDeckId] = useState('');
  const [handoff, setHandoff] = useState<DeckHandoff>(() => readDeckHandoff(typeof window === 'undefined' ? '' : window.location.search));
  const handoffRef = useRef(handoff); handoffRef.current = handoff;
  const [loading, setLoading] = useState(!!session?.account);
  const [deckError, setDeckError] = useState(false), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const reset = () => { pendingRef.current = false; setPending(false); };
    const connectedNow = () => { setConnected(true); };
    const disconnected = () => { setConnected(false); reset(); };
    socket.on('connect', connectedNow); socket.on('disconnect', disconnected);
    socket.on('error', reset); socket.on('roomFull', reset); socket.on('connect_error', reset);
    socket.on('roomCreated', reset); socket.on('roomJoined', reset); socket.on('rejoined', reset);
    return () => {
      socket.off('connect', connectedNow); socket.off('disconnect', disconnected);
      socket.off('error', reset); socket.off('roomFull', reset); socket.off('connect_error', reset);
      socket.off('roomCreated', reset); socket.off('roomJoined', reset); socket.off('rejoined', reset);
    };
  }, []);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      pendingRef.current = false; setPending(false);
      useGameStore.getState().setError('Room setup was not confirmed. Reconnect to check for an existing room before retrying.');
      socket.disconnect();
      void connectWithSession().catch(() => useGameStore.getState().setError('Unable to reconnect. Reload before retrying room setup.'));
    }, 10000);
    return () => clearTimeout(timer);
  }, [pending]);
  useEffect(() => {
    setDecks([]); setDeckError(false);
    if (!session?.account) { setDeckId(''); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    void loadSavedDecks(session.token, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setDecks(value);
      /* Default the picker to a real deck, so "Create New Room" never silently starts a
         deckless table. An explicit ?deckId= handoff still overrides this below. */
      setDeckId(previous => (previous && value.some(deck => deck.id === previous) ? previous : value[0]?.id ?? ''));
      if (handoff.kind === 'requested' && handoffRef.current.kind === 'requested' && handoffRef.current.id === handoff.id) {
        const selected = ownedHandoffDeck(handoff, value);
        if (selected) { setDeckId(selected.id); setHandoff({ kind: 'none' }); consumeDeckHandoff(); }
      }
    }).catch(() => { if (!controller.signal.aborted) setDeckError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [session?.token, session?.account?.id, refresh]);

  const selected = decks.find(deck => deck.id === deckId);
  const blockReason = accountHasRoom ? recoverableRoomId ? 'Your room is available to resume.' : 'Your account already has an active room.' : lobbyBlockReason({ signedIn: !!session?.account, loading, failed: deckError, hasDecks: !!decks.length,
    selectedDeck: !!selected, handoffPending: handoff.kind !== 'none', connected, pending });
  const showHandoff = !deckError && !accountHasRoom && handoff.kind !== 'none';
  const status = !showHandoff ? blockReason : handoff.kind === 'invalid' ? 'This deck link is invalid.'
    : !session?.account ? 'Sign in with the account that saved this deck.'
    : loading ? 'Checking the linked deck…' : 'This deck is unavailable for this account.';
  const needsDeck = session?.account && !accountHasRoom && !loading && !deckError && !decks.length && handoff.kind === 'none';
  const retryConnection = session?.account && !!selected && !loading && !deckError && !connected &&
    handoff.kind === 'none' && !accountHasRoom;
  const refreshDecks = () => setRefresh(value => value + 1);
  const resumeRoom = async () => {
    if (!recoverableRoomId || roomId) return;
    try {
      await useAuthStore.getState().recoverRoom(recoverableRoomId);
      socket.disconnect();
      setStoredRoomId(recoverableRoomId);
      useGameStore.getState().setError(null);
      socket.connect();
    } catch (error) {
      useGameStore.getState().setError(error instanceof Error ? error.message : 'Unable to resume your room.');
    }
  };
  const submitRoom = (mode: 'create' | 'join' | 'practice') => {
    if (blockReason || pendingRef.current || roomId || (mode === 'join' && !joinId.trim())) return;
    pendingRef.current = true; setPending(true);
    if (mode === 'practice') createPracticeRoom(deckId);
    else if (mode === 'create') createRoom(deckId);
    else joinRoom(joinId.trim(), deckId);
  };
  const showDeck = !!session?.account && !accountHasRoom && !roomId && (loading || !!selected);
  const showRoomActions = showDeck && !!selected && handoff.kind === 'none';
  const showSignIn = !session?.account && !accountHasRoom;

  return (
    <main className="pregame-screen start-screen" data-page-leaving={leaving}>
      <section className="pregame-panel lobby-actions" aria-labelledby="lobby-heading">
        <h1 id="lobby-heading">Play a match</h1>

        {showDeck && <section className="lobby-deck-selection" aria-labelledby="selected-deck-heading">
          <div className="lobby-deck-heading">
            <h2 id="selected-deck-heading">Selected deck</h2>
            {decksUrl && <a href={decksUrl}>Manage decks</a>}
          </div>
          {loading ? <div className="deck-selection-skeleton" aria-hidden="true"><span className="skeleton-block" /></div>
            : selected && <LobbyDeckPicker decks={decks} selected={selected}
              disabled={pending || handoff.kind !== 'none'} onSelect={setDeckId} onRefresh={refreshDecks} />}
        </section>}

        {status && <div className="lobby-status">
          <p id="room-setup-reason" role={deckError ? 'alert' : 'status'}>{status}</p>
          <div className="lobby-status-actions">
            {recoverableRoomId && <button type="button" className="pregame-action pregame-primary"
              disabled={authBusy || !!roomId} onClick={() => void resumeRoom()}>Resume room</button>}
            {showSignIn && <button type="button" className="pregame-action pregame-primary" onClick={openAccountMenu}>Sign in / Create account</button>}
            {needsDeck && decksUrl && <a className="pregame-action pregame-primary" href={decksUrl}>Build a deck</a>}
            {!accountHasRoom && (deckError || needsDeck) && <button type="button"
              className={deckError ? 'pregame-action pregame-primary' : 'pregame-action'}
              onClick={refreshDecks}>{deckError ? 'Retry decks' : 'Refresh decks'}</button>}
            {retryConnection && <button type="button" className="pregame-action pregame-primary" disabled={pending}
              onClick={() => void connectWithSession().catch(() => useGameStore.getState().setError('Unable to connect. Try again.'))}>Retry connection</button>}
            {handoff.kind !== 'none' && !accountHasRoom && <button type="button" className="pregame-action"
              onClick={() => { setHandoff({ kind: 'none' }); consumeDeckHandoff(); }}>Dismiss deck link</button>}
          </div>
        </div>}

        {showRoomActions && <div className="lobby-room-actions">
          <div className="lobby-new-match-actions">
            <button type="button" className="pregame-action" disabled={!!blockReason}
              aria-describedby={status ? 'room-setup-reason' : undefined} onClick={() => submitRoom('practice')}>Practice vs Bot</button>
            <button type="button" className="pregame-action pregame-primary" disabled={!!blockReason}
              aria-describedby={status ? 'room-setup-reason' : undefined} onClick={() => submitRoom('create')}>Create New Room</button>
          </div>
          <form className="join-row" onSubmit={event => { event.preventDefault(); submitRoom('join'); }}>
            <label htmlFor="lobby-room-code">Room code</label>
            <input id="lobby-room-code" type="text" maxLength={128} disabled={pending}
              autoComplete="off" autoCapitalize="none" spellCheck={false}
              value={joinId} onChange={event => setJoinId(event.target.value)} />
            <button type="submit" className="pregame-action" aria-describedby={status ? 'room-setup-reason' : undefined}
              disabled={!joinId.trim() || !!blockReason}>Join Room</button>
          </form>
        </div>}
      </section>
    </main>
  );
}
