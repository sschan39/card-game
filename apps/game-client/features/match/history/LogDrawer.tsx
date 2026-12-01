import { useGameStore } from '../../../store/gameStore';
import GameLog from './GameLog';

export default function LogDrawer() {
  const count = useGameStore(state => state.log.length);
  const open = useGameStore(state => state.logOpen);
  return <div className="log-drawer">
    <button type="button" aria-expanded={open} aria-controls={open ? 'match-log' : undefined} onClick={() => useGameStore.setState(state => ({ logOpen: !state.logOpen }))}>
      Log <span>{count}</span>
    </button>
    {open && <GameLog />}
  </div>;
}
