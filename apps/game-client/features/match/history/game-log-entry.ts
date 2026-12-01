import { PHASE_LABELS, type PlayerView, type ViewDelta } from '@card-game/protocol';
import { battlefieldCardLabel } from '../cards/card-label';
import { describeStackObject } from './stack-description';

/** Describe a committed update from the receiving seat's projected views. */
export function createGameLogEntry(current: PlayerView, nextRoom: PlayerView, delta: ViewDelta) {
  const summaries: string[] = delta.notifications?.map(notification => notification.summary) ?? [];
  if (nextRoom.pendingChoice && nextRoom.pendingChoice.kind !== 'waiting' && nextRoom.pendingChoice.id !== (current.pendingChoice && current.pendingChoice.kind !== 'waiting' ? current.pendingChoice.id : undefined)) summaries.push('Choice: ' + nextRoom.pendingChoice.prompt);
  if (current.pendingChoice && !nextRoom.pendingChoice) summaries.push('Choice closed');
  const added = nextRoom.stack.filter(object => !current.stack.some(previous => previous.uuid === object.uuid));
  if (added.length) summaries.push('On stack: ' + added.map(object => describeStackObject(nextRoom, object, nextRoom.viewerId)).join('; '));
  const removed = current.stack.filter(object => !nextRoom.stack.some(after => after.uuid === object.uuid));
  if (removed.length) summaries.push('Left stack: ' + removed.map(object => describeStackObject(current, object, nextRoom.viewerId)).join('; '));
  if (nextRoom.stack.length < current.stack.length) summaries.push('Stack: ' + nextRoom.stack.length + ' remaining');
  if (nextRoom.phase !== current.phase) summaries.push('Phase: ' + PHASE_LABELS[nextRoom.phase]);
  if (nextRoom.activeTurnPlayerId !== current.activeTurnPlayerId) summaries.push('Turn: ' + (nextRoom.activeTurnPlayerId === nextRoom.viewerId ? 'you' : 'opponent'));
  if (nextRoom.priorityPlayerId !== current.priorityPlayerId) summaries.push('Priority: ' + (nextRoom.priorityPlayerId === nextRoom.viewerId ? 'you' : nextRoom.priorityPlayerId ? 'opponent' : 'waiting'));
  const entered = nextRoom.battlefield.filter(card => !current.battlefield.some(before => before.uuid === card.uuid && before.state.zoneRevision === card.state.zoneRevision));
  if (entered.length) summaries.push('Entered: ' + entered.map(card => card.name).join(', '));
  if (nextRoom.combatDeclarations?.attackers && !current.combatDeclarations?.attackers) summaries.push(nextRoom.combat.length
    ? 'Attackers: ' + nextRoom.combat.map(decl => battlefieldCardLabel(nextRoom, decl.attacker)).join(', ') : 'No attackers');
  if (nextRoom.combatDeclarations?.blockers && !current.combatDeclarations?.blockers) {
    const blocks = nextRoom.combat.filter(decl => decl.blockers.length).map(decl => battlefieldCardLabel(nextRoom, decl.attacker) + ' blocked by ' + decl.blockers.map(card => battlefieldCardLabel(nextRoom, card)).join(', '));
    summaries.push(blocks.length ? 'Blocks: ' + blocks.join('; ') : 'No blocks');
  }
  if (nextRoom.combatDamage?.completed && !current.combatDamage?.completed) summaries.push('Combat damage resolved');
  const departed = current.battlefield.filter(card => !nextRoom.battlefield.some(after => after.uuid === card.uuid && after.state.zoneRevision === card.state.zoneRevision));
  if (departed.length) summaries.push('Left battlefield: ' + departed.map(card => battlefieldCardLabel(current, card)).join(', '));
  for (const [id, player] of Object.entries(nextRoom.players)) {
    const owner = id === nextRoom.viewerId ? 'Your' : 'Opponent';
    if (player.life !== current.players[id]?.life) summaries.push(owner + ' life: ' + player.life);
    if (JSON.stringify(player.mana) !== JSON.stringify(current.players[id]?.mana)) summaries.push(owner + ' mana: ' + (Object.entries(player.mana).filter(([, value]) => value > 0).map(([color, value]) => `${color}:${value}`).join(' ') || 'none'));
  }
  if (nextRoom.outcome && !current.outcome) {
    const conceded = nextRoom.outcome.losses.find(loss => loss.reason === 'concede');
    summaries.push(conceded ? (conceded.playerId === nextRoom.viewerId ? 'You conceded' : 'Opponent conceded') : 'Game over');
  }
  const summary = summaries.join(' · ') || 'State updated';
  return {
    seq: delta.seq,
    action: delta.action,
    playerId: delta.playerId,
    commandId: delta.commandId,
    summary,
    changes: delta.changes.length,
  };
}
