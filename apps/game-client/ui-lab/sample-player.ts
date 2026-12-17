import { PROTOCOL_VERSION, type PlayerView, type ViewDelta } from '@card-game/protocol';
import { useGameStore } from '../store/gameStore';

export type SampleFrame = Pick<ViewDelta, 'impacts' | 'effectVisuals' | 'feedback' | 'cardMoves'> & {
  view: PlayerView;
  after: number;
  opening?: boolean;
};

export function createSample(initial: PlayerView) {
  const frames: SampleFrame[] = [];
  let current = initial;
  return {
    initial, frames,
    add(after: number, edit: (next: PlayerView) => void, cues: Omit<SampleFrame, 'view' | 'after'> = {}) {
      current = structuredClone(current);
      edit(current);
      frames.push({ view: current, after, ...cues });
    },
  };
}

/** Stage each accepted update separately so the production board can measure both endpoints. */
export function applySampleFrame(frame: SampleFrame) {
  const { room, lastSeq, applyDelta } = useGameStore.getState();
  const { view, impacts, effectVisuals, feedback, cardMoves } = frame;
  if (room?.roomId !== view.roomId || room.viewerId !== view.viewerId) return false;
  const { players, battlefield, stack, combat, phase, priorityPlayerId, activeTurnPlayerId,
    turnNumber, status, outcome, combatDeclarations, combatDamage, pendingChoice, observations, openingHand } = view;
  applyDelta({ protocolVersion: PROTOCOL_VERSION, roomId: view.roomId, viewerId: view.viewerId, seq: lastSeq + 1,
    timestamp: Date.now(), impacts, effectVisuals, feedback, cardMoves,
    changes: Object.entries({ players, battlefield, stack, combat, phase, priorityPlayerId, activeTurnPlayerId,
      turnNumber, status, outcome, combatDeclarations, combatDamage, pendingChoice, observations, openingHand }).map(([path, value]) => ({ op: 'update', path, value })),
  }, false);
  if (frame.opening) useGameStore.setState({ openingResult: { firstPlayerId: view.activeTurnPlayerId, picks: ['rock', 'scissors'] } });
  return true;
}

export function playSampleFrames(frames: readonly SampleFrame[], rate = 1) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const apply = (index: number) => {
    if (applySampleFrame(frames[index]) && frames[index + 1]) {
      timer = setTimeout(() => apply(index + 1), frames[index + 1].after / rate);
    }
  };
  if (frames[0]) timer = setTimeout(() => apply(0), frames[0].after / rate);
  return () => clearTimeout(timer);
}
