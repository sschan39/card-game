import { useMemo, useRef } from 'react';
import { useGameStore } from '../../../store/gameStore';
import type { MatchLogEvent } from './game-log-storage';
import GameLog from './GameLog';

export default function LogDrawer() {
  const log = useGameStore(state => state.log);
  const open = useGameStore(state => state.logOpen);
  const opener = useRef<HTMLButtonElement>(null);
  const events = useMemo(() => [...log].reverse().flatMap(entry => {
    const entries: MatchLogEvent[] = entry.events ?? (entry.summary?.split(' · ')
      .filter(text => /^(Your life:|Opponent life:|Entered:|Left battlefield:|Turn:|Attackers:|Blocks:|No blocks$|No attackers$|Game over$)/.test(text))
      .map(label => ({ kind: 'board', label })) ?? []);
    return entries.map((event, index) => ({ ...event, id: `${entry.seq}-${index}` }));
  }), [log]);
  const latest = events[0];
  const close = () => {
    useGameStore.setState({ logOpen: false });
    opener.current?.focus();
  };
  return <>
    <button type="button" className="log-toggle" ref={opener} aria-expanded={open} aria-controls={open ? 'match-log' : undefined}
      onClick={() => useGameStore.setState(state => ({ logOpen: !state.logOpen }))}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}>
      <span className="log-toggle-title">Match log <span>{events.length}</span></span>
      {latest && <span className="log-toggle-recent">{latest.label}{latest.detail && ` · ${latest.detail}`}</span>}
    </button>
    {open && <GameLog events={events} close={close} />}
  </>;
}
