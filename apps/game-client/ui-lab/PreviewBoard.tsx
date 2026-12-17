import { memo, type Ref } from 'react';
import GameScreen from '../features/match/GameScreen';
import type { BoardPlayback } from '../features/match/motion/useBoardMotion';
import { MatchConnectionContext } from '../match-connection';
import socket from '../socket';

const localMatch = { socket, recover: () => {}, playtest: true } as const;

export default memo(function PreviewBoard({ boardRef, playback, inspectedTarget }: {
  boardRef?: Ref<HTMLDivElement>;
  playback?: BoardPlayback;
  inspectedTarget?: string;
}) {
  return <div ref={boardRef} className="lab-match" data-playback={playback}>
    <MatchConnectionContext.Provider value={localMatch}>
      <GameScreen playback={playback} inspectedTarget={inspectedTarget} />
    </MatchConnectionContext.Provider>
  </div>;
});
