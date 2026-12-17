import type { CardView } from '@card-game/protocol';
import '@card-game/ui/style.css';
import { useGameActions } from '../../../hooks/useGameActions';
import { useGameStore, selectTargeting } from '../../../store/gameStore';
import { ACTION_IDS } from '@card-game/protocol';
import { battlefieldTarget, createTargetingState } from '../decisions/targeting';
import { battlefieldCardLabel } from './card-label';
import { showsSummoningSickness } from '../board/card-status';
import { battlefieldAttachments, permanentStatusDetails } from '../board/permanent-statuses';
import { cardAnchor } from '../motion/board-anchors';
import { MatchCardFace } from './MatchCardFace';

interface CardComponentProps {
  card: CardView;
  zone: 'hand' | 'battlefield';
  onOpenStack?: () => void;
  onSelection?: () => void;
}

export default function CardComponent({ card, zone, onOpenStack, onSelection }: CardComponentProps) {
  const { getOptions, playerAction } = useGameActions();
  const beginTargeting = useGameStore((s) => s.beginTargeting);
  const targeting = useGameStore(selectTargeting);
  const toggleTarget = useGameStore((s) => s.toggleTarget);
  const room = useGameStore((s) => s.room);

  // Combat selection (Task 6/7): attacker/blocker click-to-select
  const combatSelection = useGameStore((s) => s.combatSelection);
  const toggleAttacker = useGameStore((s) => s.toggleAttacker);
  const selectBlocker = useGameStore((s) => s.selectBlocker);
  const assignBlocker = useGameStore((s) => s.assignBlocker);

  const target = zone === 'battlefield' ? battlefieldTarget(targeting, card) : undefined;
  const isTargetable = !!target;
  const isTargetingSource = targeting?.zone === zone && targeting.cardUuid === card.uuid;

  const isSelected =
    isTargetable &&
    targeting!.collected.some((t) => t.cardUuid === card.uuid);

  // Combat selection highlights
  const isCombatSelected = combatSelection.attackers.includes(card.uuid) || combatSelection.blockerPairs.some(pair => pair.blockerUuid === card.uuid);
  const isPendingBlocker = combatSelection.pendingBlocker === card.uuid;
  const combat = room?.legalActions?.combat;
  const permanentActions = zone === 'battlefield' && room?.status === 'playing' && !room.pendingChoice &&
    !combat && !targeting && card.state.controllerId === room.viewerId
    ? card.actions.filter(action => !action.hidden && !action.disabled) : [];
  const mana = permanentActions.length === 1 && permanentActions[0].actionId === ACTION_IDS.tapForMana
    ? permanentActions[0] : undefined;
  const opensAbilities = !onOpenStack && !mana && permanentActions.length > 0;
  const isCombatCandidate = zone === 'battlefield' && (combat?.actionId === ACTION_IDS.declareAttackers
    ? combat.attackerUuids.includes(card.uuid) : combat?.blockerUuids.includes(card.uuid));
  const isAttacking = zone === 'battlefield' && room?.combat.some(group => group.uuid === card.uuid);
  const isBlocking = zone === 'battlefield' && room?.combat.some(group => group.blockers.some(blocker => blocker.uuid === card.uuid));
  const isBlockTarget = zone === 'battlefield' && combat?.actionId === ACTION_IDS.declareBlockers &&
    combatSelection.pendingBlocker !== null && combat.attackerUuids.includes(card.uuid);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (targeting && !onOpenStack) return;
    if (onOpenStack) { onOpenStack(); return; }
    // Request the latest options before opening the context menu.
    getOptions(card.uuid, zone, { x: e.clientX, y: e.clientY });
  };

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (mana) {
      playerAction(mana.actionId, card.uuid, undefined, mana.data);
      onSelection?.();
      return;
    }
    if (onOpenStack) { onOpenStack(); return; }
    if (targeting) {
      if (target) {
        toggleTarget(target);
        onSelection?.();
      }
      return;
    }

    const declaration = room?.legalActions?.combat;
    if (zone === 'battlefield' && declaration?.actionId === ACTION_IDS.declareAttackers &&
        declaration.attackerUuids.includes(card.uuid)) {
      toggleAttacker(card.uuid);
      onSelection?.();
      return;
    }
    if (zone === 'battlefield' && declaration?.actionId === ACTION_IDS.declareBlockers &&
        declaration.blockerUuids.includes(card.uuid)) {
      selectBlocker(card.uuid);
      onSelection?.();
      return;
    }
    if (zone === 'battlefield' && declaration?.actionId === ACTION_IDS.declareBlockers && isBlockTarget) {
      assignBlocker(card.uuid);
      onSelection?.();
      return;
    }

    if (opensAbilities) {
      const { left, bottom } = event.currentTarget.getBoundingClientRect();
      getOptions(card.uuid, zone, { x: left, y: bottom });
      return;
    }

    if (zone === 'hand' && room?.status === 'playing') {
      const option = card.actions.find(action => action.actionId === card.defaultActionId);
      if (!option) return;
      if (option.disabled) {
        useGameStore.getState().setError(option.disabledReason ?? 'This card is not available to play.');
        return;
      }
      if (option.actionId === ACTION_IDS.playLand) {
        playerAction(ACTION_IDS.playLand, card.uuid, undefined, { zoneRevision: card.state.zoneRevision ?? 0 });
      } else {
        const targetingState = option.nextInput === 'targets'
          ? createTargetingState(card, zone, ACTION_IDS.castSpell, option.data, room ?? undefined)
          : null;
        if (targetingState) {
          // Enter targeting mode instead of casting immediately
          beginTargeting(targetingState);
        } else {
          playerAction(ACTION_IDS.castSpell, card.uuid);
        }
      }
    }
  };

  const label = room && zone === 'battlefield' ? battlefieldCardLabel(room, card) : card.name;
  const disabledReason = zone === 'hand' ? card.actions.find(option => option.actionId === card.defaultActionId)?.disabledReason : undefined;
  const actionDescription = mana?.label ?? (opensAbilities ? 'Open abilities' : disabledReason);
  const battlefieldStats = zone === 'battlefield' && card.cardTypes.includes('Creature') &&
    card.power !== undefined && card.toughness !== undefined ? {
      power: card.power,
      health: card.toughness - card.state.damageTaken,
      basePower: card.basePower,
      baseHealth: card.baseToughness ?? card.toughness,
      damaged: card.state.damageTaken > 0,
    } : undefined;
  const description = [actionDescription,
    battlefieldStats ? `${battlefieldStats.power} power, ${battlefieldStats.health} health remaining` : undefined].filter(Boolean).join('. ');
  const onBoard = zone === 'battlefield';
  const detailNotes = () => [
    ...card.keywords.filter(keyword => keyword !== 'ImmediateFriendlyCreatures'),
    ...(card.state.isTapped ? ['Tapped'] : []),
    ...(showsSummoningSickness(card) ? ['Summoning sick'] : []),
    ...permanentStatusDetails(card).map(status => status.detail),
    ...(room && zone === 'battlefield' ? (battlefieldAttachments(room.battlefield).get(cardAnchor('battlefield', card)) ?? [])
      .map(source => `${source.name} attached`) : []),
  ];
  return (
    <MatchCardFace
      card={card}
      layout={zone === 'battlefield' ? 'table' : 'portrait'}
      showType={zone !== 'battlefield'}
      battlefieldStats={battlefieldStats}
      role="button"
      aria-label={label}
      aria-description={description || undefined}
      data-permanent-action={mana ? 'mana' : opensAbilities ? 'abilities' : undefined}
      data-scorched={onBoard && (card.state.counters?.scorch ?? 0) > 0 || undefined}
      data-has-counters={onBoard && Object.entries(card.state.counters ?? {})
        .some(([name, amount]) => name !== 'scorch' && amount > 0) || undefined}
      data-shielded={onBoard && card.effects?.some(effect => effect.kind === 'shield') || undefined}
      data-restricted={onBoard && card.effects?.some(effect => effect.kind === 'restriction') || undefined}
      detailNotes={detailNotes}
      aria-pressed={isTargetable ? isSelected : isCombatCandidate ? isCombatSelected || isPendingBlocker : undefined}
      className={`${card.state.isTapped ? 'tapped' : ''} ${isTargetable || isBlockTarget ? 'targetable' : ''} ${isSelected ? 'selected' : ''} ${isCombatSelected ? 'combat-selected' : ''} ${isPendingBlocker ? 'pending-blocker' : ''} ${isCombatCandidate && !targeting ? 'combat-candidate' : ''} ${isAttacking ? 'is-attacking' : ''} ${isBlocking ? 'is-blocking' : ''} ${targeting && zone === 'battlefield' && !isTargetable && !isTargetingSource ? 'out-of-target' : ''} ${showsSummoningSickness(card) ? 'summoning-sick' : ''}`}
      data-targeting-source={isTargetingSource || undefined}
      onContextMenu={handleContextMenu}
      onClick={handleClick}
      title={actionDescription}
    />
  );
}
