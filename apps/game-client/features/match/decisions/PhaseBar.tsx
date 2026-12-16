import { useGameStore, selectCurrentPhase, selectIsMyTurn, selectHasPriority } from '../../../store/gameStore';
import { useGameActions } from '../../../hooks/useGameActions';
import { ACTION_IDS } from '@card-game/protocol';
import { declarationPlayer, PHASE_LABELS } from '@card-game/protocol';
import DebugControls from './DebugControls';
import AutoPassControl from './AutoPassControl';
import { useRef, useState } from 'react';
import { useMatchConnection } from '../../../match-connection';

const phaseGroups = [
  { label: 'Beginning', steps: ['stateTurnStart', 'upkeepStep', 'stateDrawPhase'] },
  { label: 'First main', steps: ['stateMainPhase'] },
  { label: 'Combat', steps: ['beginCombatStep', 'declareAttackersStep', 'declareBlockersStep', 'combatDamageStep', 'endCombatStep'] },
  { label: 'Second main', steps: ['postcombatMainPhase'] },
  { label: 'Ending', steps: ['stateEndPhase', 'cleanupStep'] },
];

export default function PhaseBar() {
  const phase = useGameStore(selectCurrentPhase);
  const isMyTurn = useGameStore(selectIsMyTurn);
  const hasPriority = useGameStore(selectHasPriority);
  const combatSelection = useGameStore((s) => s.combatSelection);
  const clearCombatSelection = useGameStore((s) => s.clearCombatSelection);
  const selectBlocker = useGameStore((s) => s.selectBlocker);
  const { playerAction } = useGameActions();
  const { recover } = useMatchConnection();
  const submission = useRef<string | null>(null);
  const [feedback, setFeedback] = useState<{ window: string; pending: boolean; message?: string }>();

  // Read status and stack from the room for UI gating (Stack is a zone, not a phase)
  const status = useGameStore((s) => s.room?.status ?? null);
  const engineState = useGameStore((s) => s.room?.engineState ?? null);
  const stackLength = useGameStore((s) => s.room?.stack.length ?? 0);
  const debugMode = useGameStore((s) => s.room?.debugMode ?? 'off');
  const room = useGameStore((s) => s.room);
  const passUntilTurn = useGameStore((s) => s.autoPass.untilTurn);
  const targeting = useGameStore((s) => s.targeting);
  const declarationOwner = room ? declarationPlayer(room) : null;
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const outcome = useGameStore((s) => s.room?.outcome);
  const ready = status === 'playing' && engineState === 'waiting_for_player' && !outcome && !room?.pendingChoice && !targeting;
  const isStackOpen = stackLength > 0;
  const commandWindow = room?.legalActions;
  const mayDeclare = ready && (commandWindow ? !!commandWindow.combat : !isStackOpen && myPlayerId !== null && declarationOwner === myPlayerId);
  const passingForTurn = passUntilTurn !== undefined && passUntilTurn === room?.turnNumber;
  const mayPass = ready && !passingForTurn && (commandWindow ? commandWindow.actions.includes(ACTION_IDS.passPriority) : hasPriority && !declarationOwner);

  const phaseLabel = phase ? PHASE_LABELS[phase] ?? phase : '—';
  const towardCombat = commandWindow ? commandWindow.actions.includes(ACTION_IDS.enterBattle) : isMyTurn && !isStackOpen && phase === 'stateMainPhase';
  const combatWindow = `${room?.roomId}:${room?.turnNumber}:${phase}`;
  const currentFeedback = feedback?.window === combatWindow ? feedback : undefined;
  const choosingBlockTarget = mayDeclare && phase === 'declareBlockersStep' && !!combatSelection.pendingBlocker;
  const submitDeclaration = (action: typeof ACTION_IDS.declareAttackers | typeof ACTION_IDS.declareBlockers, data: Record<string, unknown>) => {
    if (!room || submission.current === combatWindow) return;
    submission.current = combatWindow;
    setFeedback({ window: combatWindow, pending: true });
    const commandId = playerAction(action, undefined, undefined, data, receipt => {
      if (submission.current !== combatWindow) return;
      submission.current = null;
      const current = useGameStore.getState();
      if (current.roomId !== room.roomId || current.room?.viewerId !== room.viewerId || current.room.turnNumber !== room.turnNumber || current.room.phase !== phase) return;
      if (receipt?.accepted === false) {
        setFeedback({ window: combatWindow, pending: false, message: receipt.message });
        return;
      }
      const completed = action === ACTION_IDS.declareAttackers ? current.room.combatDeclarations?.attackers : current.room.combatDeclarations?.blockers;
      if (!completed && !current.room.pendingChoice) recover();
      setFeedback({ window: combatWindow, pending: false,
        message: !receipt && !completed ? 'Checking the board. If the declaration is still open, submit it again.' : undefined });
    });
    if (!commandId) { submission.current = null; setFeedback(undefined); }
  };
  const statusLabel = room?.pendingChoice ? room.pendingChoice.playerId !== myPlayerId ? 'Opponent choosing' : null
    : engineState === 'resolving_stack' ? 'Resolving…'
    : engineState === 'state_based_actions' ? 'Updating…'
    : declarationOwner && declarationOwner !== myPlayerId ? 'Opponent declaring'
    : passingForTurn ? 'Passing this turn'
    : !mayDeclare && !mayPass && !targeting && !room?.pendingChoice && !hasPriority ? 'Opponent’s priority'
    : null;

  return (
    <div className="phase-bar" data-declaration={mayDeclare || undefined}>
      <div className="phase-heading">
        <ol className="phase-track" aria-label="Turn phases">
          {phaseGroups.map(({ label, steps }) => (
            <li key={label} aria-current={phase && steps.includes(phase) ? 'step' : undefined}>
              <span className="sr-only">{label}</span>
            </li>
          ))}
        </ol>
        {status === 'playing' && !outcome && (
          <details className="priority-settings">
            <summary aria-label="Priority settings">⋯</summary>
            <AutoPassControl />
          </details>
        )}
      </div>
      <div className="phase-state">
        <strong>{phaseLabel}</strong>
        {status === 'playing' && !outcome && statusLabel && <span role="status">{statusLabel}</span>}
      </div>
      {mayDeclare && currentFeedback?.message && <p className="declaration-error" role="alert">{currentFeedback.message}</p>}
      {choosingBlockTarget && <p className="declaration-instruction" role="status">Click an attacking creature to block it.</p>}
      {status === 'playing' && (
        <div className="phase-actions">
          {/* Declare Attackers: active player decision, before the response window.
              Click creatures on the battlefield to toggle selection. */}
          {mayDeclare && phase === 'declareAttackersStep' && (
            <button
              className="primary-action"
              disabled={currentFeedback?.pending}
              onClick={() => submitDeclaration(ACTION_IDS.declareAttackers, { attackers: combatSelection.attackers.map(cardUuid => ({ cardUuid })) })}
            >
              {currentFeedback?.pending ? 'Submitting…' : combatSelection.attackers.length ? `Attack with ${combatSelection.attackers.length}` : 'No attacks'}
            </button>
          )}
          {/* Declare Blockers: defender decision, independent of priority.
              Click your creatures to select a blocker, then click an attacker to pair. */}
          {mayDeclare && phase === 'declareBlockersStep' && !choosingBlockTarget && (
            <>
              <button
                className="primary-action"
                disabled={currentFeedback?.pending}
                onClick={() => {
                  const assignments = combatSelection.blockerPairs.reduce(
                    (acc, pair) => {
                      const existing = acc.find((a) => a.attackerUuid === pair.attackerUuid);
                      if (existing) {
                        existing.blockerUuids.push(pair.blockerUuid);
                      } else {
                        acc.push({ attackerUuid: pair.attackerUuid, blockerUuids: [pair.blockerUuid] });
                      }
                      return acc;
                    },
                    [] as { attackerUuid: string; blockerUuids: string[] }[],
                  );
                  submitDeclaration(ACTION_IDS.declareBlockers, { assignments });
                }}
              >
                {currentFeedback?.pending ? 'Submitting…' : combatSelection.blockerPairs.length ? `Block with ${combatSelection.blockerPairs.length}` : 'No blocks'}
              </button>
            </>
          )}
          {choosingBlockTarget && (
            <button className="secondary-action" onClick={() => selectBlocker(combatSelection.pendingBlocker!)}>Cancel selection</button>
          )}
          {mayDeclare && !choosingBlockTarget && (combatSelection.attackers.length > 0 || combatSelection.blockerPairs.length > 0) && (
            <button className="secondary-action" onClick={clearCombatSelection}>Clear</button>
          )}
          {/* Pass Priority: whoever has priority can pass (MTG 116.3d) */}
          {mayPass && (
            <button className="primary-action" onClick={() => playerAction(towardCombat ? ACTION_IDS.enterBattle : ACTION_IDS.passPriority)}>
              {towardCombat ? 'Go to combat' : isStackOpen ? 'Pass response' : 'Pass priority'}
            </button>
          )}
        </div>
      )}
      <DebugControls mode={debugMode} stackLength={stackLength} ready={ready} actions={commandWindow?.actions} onAction={playerAction} />
    </div>
  );
}
