import { memo, type Ref } from 'react';
import GameScreen from '../features/match/GameScreen';
import { MatchConnectionContext } from '../match-connection';
import socket from '../socket';

const localMatch = { socket, recover: () => {}, playtest: true } as const;

export default memo(function PreviewBoard({ boardRef }: { boardRef: Ref<HTMLDivElement> }) {
  return <div ref={boardRef} className="lab-match">
    <MatchConnectionContext.Provider value={localMatch}><GameScreen /></MatchConnectionContext.Provider>
  </div>;
});
