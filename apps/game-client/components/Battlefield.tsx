import { useMemo, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore, selectMyBattlefield, selectOpponentBattlefield } from '../store/gameStore';
import OpeningRound from './OpeningRound';
import PermanentHalf from './board/PermanentHalf';
import { battlefieldAttachments } from '../presentation/permanent-statuses';
import { cardAnchor } from '../presentation/board-anchors';

/**
 * Two halves of the table with combat at the center line.
 */
export default function Battlefield({ center }: { center?: ReactNode } = {}) {
  const myBattlefield = useGameStore(useShallow(selectMyBattlefield));
  const opponentBattlefield = useGameStore(useShallow(selectOpponentBattlefield));
  const room = useGameStore(s => s.room);
  const viewerId = useGameStore(s => s.myPlayerId);
  const targeting = useGameStore(s => s.targeting);
  const selection = useGameStore(s => s.combatSelection);
  const cards = room?.battlefield;
  const attachments = useMemo(() => battlefieldAttachments(cards ?? []), [cards]);
  const tucked = useMemo(() => new Set([...attachments.values()].flat()
    .map(card => cardAnchor('battlefield', card)).filter(anchor => !attachments.has(anchor))), [attachments]);

  // Each participant needs a distinct endpoint while combat or targeting is visible.
  const combatIds = new Set([
    ...selection.attackers,
    ...(selection.pendingBlocker ? [selection.pendingBlocker] : []),
    ...selection.blockerPairs.map(pair => pair.blockerUuid),
    ...room?.combat.flatMap(group => [group.uuid, ...group.blockers.map(card => card.uuid)]) ?? [],
  ]);
  const top = room?.stack[room.stack.length - 1];
  const targets = [
    ...top?.targets ?? [],
    ...targeting?.completedGroups?.flatMap(group => group.targets) ?? [],
    ...targeting?.collected ?? [],
  ];
  const separate = new Set(cards?.filter(card => combatIds.has(card.uuid) || targets.some(target =>
    target.cardUuid === card.uuid && (target.zoneRevision === undefined || target.zoneRevision === (card.state.zoneRevision ?? 0)),
  )).map(card => cardAnchor('battlefield', card)));

  return (
    <div className="battlefield">
      <h2 className="sr-only">Permanents</h2>
      <PermanentHalf cards={opponentBattlefield} side="opponent" attachments={attachments} tucked={tucked} separate={separate} />
      <div className="battlefield-center">
        <div className="battlefield-divider">
          {room?.status === 'playing' && <span>{viewerId === room.activeTurnPlayerId ? 'Your turn' : 'Opponent’s turn'} · {room.turnNumber}</span>}
          {room?.status === 'waiting' && <OpeningRound />}
        </div>
        {center}
      </div>
      <PermanentHalf cards={myBattlefield} side="you" attachments={attachments} tucked={tucked} separate={separate} />
    </div>
  );
}
