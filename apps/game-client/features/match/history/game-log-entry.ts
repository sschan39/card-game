import { PHASE_LABELS, type PlayerView, type StackView, type ViewDelta } from '@card-game/protocol';
import { battlefieldCardLabel } from '../cards/card-label';
import { describeStackObject } from './stack-description';
import type { GameLogEntry, MatchLogEvent } from './game-log-storage';

const stackName = (object: StackView) => object.presentation?.sourceName ?? object.source?.name ?? 'An effect';

/** Describe a committed update from the receiving seat's projected views. */
export function createGameLogEntry(current: PlayerView, nextRoom: PlayerView, delta: ViewDelta): GameLogEntry & { summary: string } {
  const events: MatchLogEvent[] = [];
  const viewer = nextRoom.viewerId;
  const summaries: string[] = delta.notifications?.map(notification => notification.summary) ?? [];
  if (nextRoom.turnNumber !== current.turnNumber || nextRoom.activeTurnPlayerId !== current.activeTurnPlayerId) {
    events.push({ kind: 'turn', label: nextRoom.activeTurnPlayerId === viewer ? 'Your turn' : 'Opponent’s turn', detail: `Turn ${nextRoom.turnNumber}` });
  }
  for (const notification of delta.notifications ?? []) {
    const name = notification.summary.split(' · ')[0];
    if (notification.eventId === 'CARD_REVEALED') {
      events.push({ kind: 'reveal', label: name.replace(/^Revealed: /, '') });
    } else if (notification.eventId === 'ACTION_RESOLVED') {
      events.push({ kind: 'resolve', label: name.replace(/^Resolved immediately: /, ''), detail: 'Resolved immediately' });
    }
  }
  if (nextRoom.pendingChoice && nextRoom.pendingChoice.kind !== 'waiting' && nextRoom.pendingChoice.id !== (current.pendingChoice && current.pendingChoice.kind !== 'waiting' ? current.pendingChoice.id : undefined)) summaries.push('Choice: ' + nextRoom.pendingChoice.prompt);
  if (current.pendingChoice && !nextRoom.pendingChoice) summaries.push('Choice closed');
  const added = nextRoom.stack.filter(object => !current.stack.some(previous => previous.uuid === object.uuid));
  if (added.length) summaries.push('On stack: ' + added.map(object => describeStackObject(nextRoom, object, nextRoom.viewerId)).join('; '));
  for (const object of added) {
    const actor = object.controllerId === viewer ? 'You' : 'Opponent';
    const detail = object.type === 'spell' ? actor + ' cast a spell'
      : object.type === 'activated' ? actor + ' activated an ability' : 'Ability triggered';
    events.push({ kind: 'cast', label: stackName(object), detail, cardId: object.source?.definitionId });
  }
  const removed = current.stack.filter(object => !nextRoom.stack.some(after => after.uuid === object.uuid));
  if (removed.length) summaries.push('Left stack: ' + removed.map(object => describeStackObject(current, object, nextRoom.viewerId)).join('; '));
  for (const object of removed) {
    const result = delta.feedback?.find(cue => cue.target.kind === 'stack' && cue.target.stackUuid === object.uuid &&
      (cue.kind === 'resolved' || cue.kind === 'countered' || cue.kind === 'lost-target'))?.kind;
    const detail = result === 'countered' || object.countered ? 'Countered'
      : result === 'lost-target' || object.fizzled ? 'No legal targets'
      : result === 'resolved' ? 'Resolved' : 'Left the stack';
    events.push({ kind: 'resolve', label: stackName(object), detail, cardId: object.source?.definitionId });
  }
  if (nextRoom.stack.length < current.stack.length) summaries.push('Stack: ' + nextRoom.stack.length + ' remaining');
  if (nextRoom.phase !== current.phase) summaries.push('Phase: ' + PHASE_LABELS[nextRoom.phase]);
  if (nextRoom.activeTurnPlayerId !== current.activeTurnPlayerId) summaries.push('Turn: ' + (nextRoom.activeTurnPlayerId === nextRoom.viewerId ? 'you' : 'opponent'));
  if (nextRoom.priorityPlayerId !== current.priorityPlayerId) summaries.push('Priority: ' + (nextRoom.priorityPlayerId === nextRoom.viewerId ? 'you' : nextRoom.priorityPlayerId ? 'opponent' : 'waiting'));
  const entered = nextRoom.battlefield.filter(card => !current.battlefield.some(before => before.uuid === card.uuid && before.state.zoneRevision === card.state.zoneRevision));
  if (entered.length) summaries.push('Entered: ' + entered.map(card => card.name).join(', '));
  for (const card of entered) events.push({ kind: 'board', label: card.name, detail: 'Entered the battlefield', cardId: card.definitionId });
  if (nextRoom.combatDeclarations?.attackers && !current.combatDeclarations?.attackers) {
    const attackers = nextRoom.combat.map(decl => battlefieldCardLabel(nextRoom, decl.attacker)).join(', ');
    summaries.push(attackers ? 'Attackers: ' + attackers : 'No attackers');
    events.push({ kind: 'combat', label: attackers ? 'Attackers declared' : 'No attackers', detail: attackers || undefined });
  }
  if (nextRoom.combatDeclarations?.blockers && !current.combatDeclarations?.blockers) {
    const blocks = nextRoom.combat.filter(decl => decl.blockers.length).map(decl => battlefieldCardLabel(nextRoom, decl.attacker) + ' blocked by ' + decl.blockers.map(card => battlefieldCardLabel(nextRoom, card)).join(', '));
    summaries.push(blocks.length ? 'Blocks: ' + blocks.join('; ') : 'No blocks');
    events.push({ kind: 'combat', label: blocks.length ? 'Blocks declared' : 'No blocks', detail: blocks.join('; ') || undefined });
  }
  if (nextRoom.combatDamage?.completed && !current.combatDamage?.completed) {
    summaries.push('Combat damage resolved');
    events.push({ kind: 'combat', label: 'Combat damage resolved' });
  }
  const departed = current.battlefield.filter(card => !nextRoom.battlefield.some(after => after.uuid === card.uuid && after.state.zoneRevision === card.state.zoneRevision));
  if (departed.length) summaries.push('Left battlefield: ' + departed.map(card => battlefieldCardLabel(current, card)).join(', '));
  for (const card of departed) events.push({ kind: 'board', label: card.name, detail: 'Left the battlefield', cardId: card.definitionId });
  for (const [id, player] of Object.entries(nextRoom.players)) {
    const owner = id === nextRoom.viewerId ? 'Your' : 'Opponent';
    const previousLife = current.players[id]?.life;
    if (previousLife !== undefined && player.life !== previousLife) {
      summaries.push(owner + ' life: ' + player.life);
      events.push({ kind: 'life', label: `${id === viewer ? 'Your' : 'Opponent’s'} life`, detail: `${previousLife} → ${player.life}` });
    }
    const drawn = (delta.cardMoves ?? []).filter(move => move.from.zone === 'library' && move.to.zone === 'hand' && move.to.playerId === id)
      .reduce((count, move) => count + (move.count ?? 1), 0);
    if (drawn) events.push({ kind: 'board', label: `${id === viewer ? 'You' : 'Opponent'} moved ${drawn} ${drawn === 1 ? 'card' : 'cards'} from deck to hand` });
    if (JSON.stringify(player.mana) !== JSON.stringify(current.players[id]?.mana)) summaries.push(owner + ' mana: ' + (Object.entries(player.mana).filter(([, value]) => value > 0).map(([color, value]) => `${color}:${value}`).join(' ') || 'none'));
  }
  if (nextRoom.outcome && !current.outcome) {
    const conceded = nextRoom.outcome.losses.find(loss => loss.reason === 'concede');
    const label = conceded ? (conceded.playerId === viewer ? 'You conceded' : 'Opponent conceded') : 'Game over';
    summaries.push(label);
    events.push({ kind: 'life', label });
  }
  const summary = summaries.join(' · ') || 'State updated';
  return {
    seq: delta.seq,
    action: delta.action,
    playerId: delta.playerId,
    commandId: delta.commandId,
    summary,
    changes: delta.changes.length,
    events,
  };
}
