import { useGameStore } from '../../store/gameStore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ACTION_IDS, PROTOCOL_VERSION, type PlayerView } from '@card-game/protocol';
import { useGameActions } from '../../hooks/useGameActions';
import { CardBack, reducedMotionQuery, usePageEntrance } from '@card-game/ui';
import { useMatchConnection } from '../../match-connection';
import { getAutoPassPreference } from '../../session';
import { useBoardMotion, type BoardPlayback } from './motion/useBoardMotion';
import type { ImpactSound } from './motion/impact-motion';
import { feedbackLabel } from './motion/feedback-motion';
import { useMatchAudio } from './audio/useMatchAudio';
import { TargetingLines } from './decisions/TargetingLines';
import { STACK_LANE } from './motion/board-anchors';
import '../../styles/match-overlays.css';
import battleTable from '../../assets/battle-table.webp';
import PlayerInfo from './board/PlayerInfo';
import OpponentInfo from './board/OpponentInfo';
import Hand from './board/Hand';
import Battlefield from './board/Battlefield';
import StackDisplay from './history/StackDisplay';
import CombatDisplay from './decisions/CombatDisplay';
import PhaseBar from './decisions/PhaseBar';
import LogDrawer from './history/LogDrawer';
import ContextMenu from './decisions/ContextMenu';
import TargetSelector from './decisions/TargetSelector';
import ChoicePanel from './decisions/ChoicePanel';
import CardObservations from './cards/CardObservations';
import RoomControls from './decisions/RoomControls';
import { GraveyardPanel } from './cards/Graveyards';
import type { GraveyardSelection } from './cards/SeatPiles';

function matchResult(outcome: PlayerView['outcome'], viewerId: string | null): {
  kind: 'victory' | 'defeat' | 'draw'; title: string; reason?: string;
} {
  if (!outcome) return { kind: 'draw', title: 'Game over' };
  if (outcome.type === 'draw') {
    return { kind: 'draw', title: 'Draw', reason: 'Both players lost on the same turn.' };
  }
  const won = outcome.winnerId === viewerId;
  const loser = won ? 'Your opponent' : 'You';
  const reasons = {
    concede: loser + ' conceded.',
    failed_draw: loser + ' ran out of cards.',
    life_total: loser + ' reached zero life.',
  };
  return {
    kind: won ? 'victory' : 'defeat',
    title: won ? 'You win' : 'You lose',
    reason: outcome.losses[0] && reasons[outcome.losses[0].reason],
  };
}

export default function GameScreen({ leaving = false, playback, inspectedTarget }: {
  leaving?: boolean;
  playback?: BoardPlayback;
  inspectedTarget?: string;
} = {}) {
  const room = useGameStore((s) => s.room);
  const roomSync = useGameStore((s) => s.roomSync);
  const targeting = useGameStore((s) => s.targeting);
  const feedback = useGameStore((s) => s.lastFeedback);
  const matchPaused = useGameStore((s) => s.matchPaused);
  const canReplayPractice = useGameStore((s) => s.canReplayPractice);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const [graveyard, setGraveyard] = useState<GraveyardSelection | null>(null);
  const [stackPreview, setStackPreview] = useState<string | null>(null);
  const { socket, recover, playtest } = useMatchConnection();
  const { leaveRoom, setAutoPass, playerAction } = useGameActions();
  const prioritySession = useRef<string | null>(null);
  const connectionId = socket.id;
  const roomId = room?.roomId;
  const playing = room?.status === 'playing';
  useEffect(() => {
    if (playtest || !playing || roomSync !== 'live' || matchPaused || !roomId || !connectionId) return;
    const session = connectionId + '/' + roomId;
    if (prioritySession.current === session) return;
    prioritySession.current = session;
    setAutoPass(getAutoPassPreference());
  }, [connectionId, matchPaused, playing, playtest, roomId, roomSync, setAutoPass]);
  const [reviewedRoom, setReviewedRoom] = useState<string | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState('');
  const replayPending = useRef(false);
  const resultDialog = useRef<HTMLDialogElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const resultButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const effects = useRef<HTMLDivElement>(null);
  const lastContact = useRef(0);
  const announcedOutcome = useRef<PlayerView['outcome']>(undefined);
  const sound = useMatchAudio(playback === 'reduced');
  const impactAt = useCallback((delay: number, cue?: ImpactSound) => {
    lastContact.current = performance.now() + delay;
    sound.impactAt(delay, cue);
  }, [sound.impactAt]);
  useBoardMotion(stage, effects, room, impactAt, playback);
  /* Every seat, the field and the hand read from `room`, which starts null: the board
     that mounts before the snapshot is an empty shell. The entrance therefore waits
     for the live sync, and the skeleton below holds the geometry in the meantime. */
  const entered = usePageEntrance({ ready: roomSync === 'live' && !!room, images: [battleTable] });

  const gameOver = room?.status === 'gameOver';
  const result = gameOver ? matchResult(room?.outcome, myPlayerId) : null;
  const showResult = gameOver && reviewedRoom !== room?.roomId;
  useEffect(() => {
    if (!gameOver) {
      setReviewedRoom(null);
      announcedOutcome.current = undefined;
      return;
    }
    if (showResult) {
      const live = useGameStore.getState().viewUpdate === 'delta';
      const open = () => {
        const dialog = resultDialog.current;
        if (dialog && !dialog.open) dialog.showModal();
        if (live && result && room?.outcome && room.outcome !== announcedOutcome.current) {
          announcedOutcome.current = room.outcome;
          sound.playResult(result.kind);
        }
        resultHeading.current?.focus();
      };
      const delay = live && !reducedMotionQuery()?.matches ? Math.max(0, lastContact.current - performance.now() + 90) : 0;
      if (delay > 0) {
        const timer = window.setTimeout(open, delay);
        return () => window.clearTimeout(timer);
      }
      open();
    } else {
      resultButton.current?.focus();
    }
  }, [gameOver, showResult, result?.kind, room?.outcome, sound.playResult]);
  const unavailable = roomSync !== 'live' || matchPaused;
  const choiceOpen = !!room?.pendingChoice;
  const ownsChoice = room?.pendingChoice && room.pendingChoice.playerId === myPlayerId;
  const boardChoice = !!(ownsChoice && targeting?.choice);
  const choiceBlocksBoard = choiceOpen && !boardChoice;
  const blocked = unavailable || gameOver || choiceBlocksBoard;
  const lockCards = unavailable || showResult || choiceBlocksBoard && !gameOver;
  const graveyardPlayer = graveyard && room?.players[graveyard.playerId];
  const syncLabel = {
    waiting: 'Loading board',
    live: matchPaused ? 'Match paused · Account service unavailable' : 'Live',
    offline: 'Connection lost',
    recovering: 'Restoring board',
    'sync-failed': 'Board sync timed out',
  }[roomSync];
  const canRetry = roomSync === 'offline' || roomSync === 'sync-failed';

  function reviewBoard() {
    setReviewedRoom(roomId ?? null);
  }

  async function replayPractice() {
    if (!roomId || unavailable || replayPending.current) return;
    replayPending.current = true;
    setReplaying(true);
    setReplayError('');
    try {
      const result = await socket.timeout(5000).emitWithAck('replayPracticeRoom', { protocolVersion: PROTOCOL_VERSION, roomId });
      if (!result.accepted) setReplayError(result.message);
    } catch {
      if (useGameStore.getState().roomId === roomId) setReplayError('Could not confirm the new match. Try again after reconnecting.');
    } finally {
      replayPending.current = false;
      setReplaying(false);
    }
  }

  return (
    <>
      <main className="game-screen" aria-label="Match" data-page-leaving={leaving}>
        {/* The board's own geometry, held while the snapshot is in flight: banner,
            both seats, the field and five card backs in the hand dock. */}
        <div className="board-skeleton" data-page-skeleton data-entered={entered} aria-hidden="true">
          <div className="board-skeleton-banner skeleton-block" />
          <div className="board-skeleton-seat skeleton-block" />
          <div className="board-skeleton-field skeleton-block" />
          <div className="board-skeleton-seat skeleton-block" />
          <div className="board-skeleton-hand">
            {Array.from({ length: 5 }, (_, index) => <CardBack key={index} className="board-skeleton-card" />)}
          </div>
        </div>
        <div className="board-stage" data-page-stage data-entered={entered} ref={stage}>
          <div className="board-banner">
            <span className="board-sync" data-state={matchPaused && roomSync === 'live' ? 'paused' : roomSync} role="status">{syncLabel}</span>
            {canRetry && <button onClick={recover}>Retry</button>}
            {room?.status === 'playing' && <button type="button" className="match-sound"
              aria-label="Game sound" aria-pressed={sound.enabled} title={sound.enabled ? 'Mute game sound' : 'Enable game sound'}
              onClick={sound.toggle}>♪</button>}
            {!gameOver && <div inert={unavailable}><RoomControls /></div>}
            {gameOver && !showResult && (
              <>
                <button ref={resultButton} onClick={() => setReviewedRoom(null)}>Match result</button>
                {!playtest && <button disabled={unavailable} onClick={leaveRoom}>Return to lobby</button>}
              </>
            )}
          </div>
          <div className="board-seat board-top" data-active-turn={room?.status === 'playing' && room.activeTurnPlayerId !== myPlayerId}
            data-priority={playing && !!room.priorityPlayerId && room.priorityPlayerId !== myPlayerId || undefined}><OpponentInfo targetingEnabled={!blocked} openGraveyard={setGraveyard} /></div>
          <div className="board-field" inert={lockCards}>
            <Battlefield center={<CombatDisplay />} inspectedTarget={inspectedTarget} />
          </div>
          <div className="board-seat board-bottom" data-active-turn={room?.status === 'playing' && room.activeTurnPlayerId === myPlayerId}
            data-priority={playing && !!room.priorityPlayerId && room.priorityPlayerId === myPlayerId || undefined}><PlayerInfo targetingEnabled={!blocked} openGraveyard={setGraveyard} /></div>
          <aside className="board-rail" aria-label="Stack and match history">
            <div className="board-rail-history">
              <div className="board-stack" data-board-anchor={STACK_LANE} inert={blocked}>
                {room && <StackDisplay key={room.roomId} room={room} onPreview={setStackPreview} />}
              </div>
              <LogDrawer />
            </div>
            <div className="board-pill" inert={unavailable}>
              <CardObservations />
            </div>
          </aside>
          <div className="board-command"
            data-phase-dock={room?.status === 'playing' && !ownsChoice && (blocked || !targeting) || undefined}
            inert={unavailable}>
            {room?.openingHand ? <section className="opening-hand-actions" aria-label="Opening hand">
              {room.openingHand.kept ? <span role="status">Opponent choosing hand</span> : <>
                {room.openingHand.canRedraw && <button type="button" onClick={() => playerAction(ACTION_IDS.mulligan)}>Redraw once</button>}
                <button type="button" className="primary-action" onClick={() => playerAction(ACTION_IDS.keepOpening)}>Keep hand</button>
              </>}
            </section> : !blocked && targeting ? <TargetSelector />
              : !gameOver && ownsChoice ? <div className="board-command-choice"><ChoicePanel /></div>
              : room?.status === 'playing' && <PhaseBar />}
          </div>
          <div className="hand-dock" inert={lockCards || boardChoice}>
            <Hand />
          </div>
          {room?.status === 'playing' && <TargetingLines board={stage} room={room} stackPreview={stackPreview} />}
          <div className="sr-only" role="status">
            {feedback?.filter(cue => cue.kind === 'countered' || cue.kind === 'lost-target' || cue.kind === 'prevented')
              .map(feedbackLabel).join('. ')}
          </div>
          <div className="board-effects" ref={effects} aria-hidden="true" inert />
        </div>
        {!blocked && !choiceOpen && <ContextMenu />}
        {graveyard && graveyardPlayer && <GraveyardPanel opener={graveyard.opener} label={graveyard.label}
          cards={graveyardPlayer.graveyard} onClose={() => setGraveyard(null)} />}
        {showResult && result && (
          <dialog ref={resultDialog} className="game-outcome" data-result={result.kind}
            aria-labelledby="match-outcome-title" aria-describedby={result.reason ? 'match-outcome-reason' : undefined}
            onCancel={(event) => { event.preventDefault(); if (!replayPending.current) reviewBoard(); }}>
            <h2 ref={resultHeading} id="match-outcome-title" tabIndex={-1}>{result.title}</h2>
            {result.reason && <p id="match-outcome-reason">{result.reason}</p>}
            {!playtest && unavailable && <p role="status">{syncLabel}</p>}
            {replayError && <p role="alert">{replayError}</p>}
            <div className="game-outcome-actions">
              {!playtest && canReplayPractice && <button className="primary-action" disabled={unavailable || replaying}
                onClick={() => void replayPractice()}>{replaying ? 'Starting match…' : 'Play again'}</button>}
              {!playtest && <button className={canReplayPractice ? undefined : 'primary-action'} disabled={unavailable || replaying} onClick={leaveRoom}>Return to lobby</button>}
              {!playtest && canRetry && <button disabled={replaying} onClick={recover}>Retry</button>}
              <button disabled={replaying} onClick={reviewBoard}>Review board</button>
            </div>
          </dialog>
        )}
      </main>
    </>
  );
}
