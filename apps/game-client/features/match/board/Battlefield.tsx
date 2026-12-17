import { useMemo, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore, selectMyBattlefield, selectOpponentBattlefield } from '../../../store/gameStore';
import OpeningRound from '../../lobby/OpeningRound';
import PermanentHalf from './PermanentHalf';
import { battlefieldAttachments } from './permanent-statuses';
import { cardAnchor, TABLE_CENTER } from '../motion/board-anchors';

/**
 * Two halves of the table with combat at the center line.
 */
export default function Battlefield({ center, inspectedTarget }: { center?: ReactNode; inspectedTarget?: string } = {}) {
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
  const targets = [
    ...room?.stack.flatMap(effect => effect.targets ?? []) ?? [],
    ...targeting?.completedGroups?.flatMap(group => group.targets) ?? [],
    ...targeting?.collected ?? [],
  ];
  const separate = new Set(cards?.filter(card => combatIds.has(card.uuid) ||
    targeting?.zone === 'battlefield' && targeting.cardUuid === card.uuid || targets.some(target =>
    target.cardUuid === card.uuid && (target.zoneRevision === undefined || target.zoneRevision === (card.state.zoneRevision ?? 0)),
  )).map(card => cardAnchor('battlefield', card)));
  if (inspectedTarget) separate.add(inspectedTarget);
  const combatRoles = new Map<string, 'attacker' | 'blocker'>();
  for (const group of room?.combat ?? []) {
    combatRoles.set(group.attacker.uuid, 'attacker');
    for (const blocker of group.blockers) combatRoles.set(blocker.uuid, 'blocker');
  }

  return (
    <div className="battlefield">
      <h2 className="sr-only">Permanents</h2>
      <PermanentHalf cards={opponentBattlefield} side="opponent" attachments={attachments} tucked={tucked} separate={separate}
        combatRoles={combatRoles} inspectedTarget={inspectedTarget} />
      <div className="battlefield-center">
        <div className="battlefield-divider" data-board-anchor={TABLE_CENTER}>
          {room?.status === 'playing' && <span>{viewerId === room.activeTurnPlayerId ? 'Your turn' : 'Opponent’s turn'} · {room.turnNumber}</span>}
          {room?.status === 'waiting' && <OpeningRound />}
        </div>
        {center}
      </div>
      <PermanentHalf cards={myBattlefield} side="you" attachments={attachments} tucked={tucked} separate={separate}
        combatRoles={combatRoles} inspectedTarget={inspectedTarget} />
    </div>
  );
}
