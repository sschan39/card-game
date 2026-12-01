import { useGameStore } from '../../../store/gameStore';
import { useGameActions } from '../../../hooks/useGameActions';
import { useMatchConnection } from '../../../match-connection';
import { setAutoPassPreference } from '../../../session';

export default function AutoPassControl() {
  const { enabled, untilTurn } = useGameStore(state => state.autoPass);
  const turnNumber = useGameStore(state => state.room?.turnNumber);
  const canSetMode = useGameStore(state => state.roomSync === 'live');
  const targeting = useGameStore(state => state.targeting);
  const { setAutoPass } = useGameActions();
  const { playtest } = useMatchConnection();
  const passing = untilTurn !== undefined && untilTurn === turnNumber;
  function setMode(enabled: boolean) {
    if (!playtest) setAutoPassPreference(enabled);
    setAutoPass(enabled);
  }

  return <div className="auto-pass-control" role="group" aria-label="Priority controls">
    <div className="priority-modes">
      <button type="button" aria-pressed={enabled && !passing} disabled={!canSetMode}
        title="Skip windows with no legal plays and combat declarations with no eligible cards."
        onClick={() => setMode(true)}>Auto</button>
      <button type="button" aria-pressed={!enabled && !passing} disabled={!canSetMode}
        title="Stop whenever you get priority, even with no legal plays."
        onClick={() => setMode(false)}>Full Control</button>
    </div>
    <button type="button" className="turn-pass" aria-pressed={passing}
      disabled={!canSetMode || (!passing && (!!targeting || turnNumber === undefined))}
      title={passing ? 'Return to your previous priority mode.' : 'Skip optional plays for the rest of this turn. Combat declarations and required choices still stop play.'}
      onClick={() => setAutoPass(enabled, passing ? undefined : turnNumber)}>
      {passing ? 'Stop passing' : 'Pass for this turn'}
    </button>
  </div>;
}
