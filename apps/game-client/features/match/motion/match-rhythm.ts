import type { BoardFeedbackView, PlayerView } from '@card-game/protocol';
import { motionTiming } from '../../../config/animations';
import { cardAnchor, seatAnchor, type Anchors } from './board-anchors';
import { playCue } from './card-motion';
import type { BoardCue } from './board-transitions';

const combatPhases = new Set<PlayerView['phase']>(['beginCombatStep', 'declareAttackersStep', 'declareBlockersStep', 'combatDamageStep', 'endCombatStep']);

export function phaseFeedback(before: PlayerView | null, after: PlayerView): BoardFeedbackView[] {
  if (before?.roomId !== after.roomId || before.viewerId !== after.viewerId || after.status !== 'playing') return [];
  const target = { kind: 'center' } as const;
  if (after.turnNumber > before.turnNumber) return [{ kind: 'turn', target }];
  if (combatPhases.has(after.phase) && !combatPhases.has(before.phase)) return [{ kind: 'combat-entry', target }];
  return [];
}

/** A live opening notification is the only snapshot that asks for an entrance deal. */
export function playOpeningDeal(room: PlayerView, anchors: Anchors, layer: HTMLElement, playerId?: string, delay = 0) {
  return Object.values(room.players).flatMap(player => {
    if (playerId && player.id !== playerId) return [];
    const from = seatAnchor('deck', player.id);
    const visible = player.id === room.viewerId;
    const count = visible ? Math.min(player.hand.length, 8) : Math.min(player.handCount, 4);
    return Array.from({ length: count }, (_, i) => {
      const card = visible ? player.hand[i] : undefined;
      const to = card ? cardAnchor('hand', card) : seatAnchor('hand', player.id);
      return playCue({ kind: 'move', card, from, to }, anchors, anchors, layer, delay + i * motionTiming.moveStaggerMs);
    }).filter((motion): motion is Animation => !!motion);
  });
}

export function redrawCue(cue: BoardCue, playerId: string, view: PlayerView) {
  const inHand = (key: string) => key === seatAnchor('hand', playerId) ||
    (playerId === view.viewerId && key.startsWith('hand:'));
  const deck = seatAnchor('deck', playerId);
  if (cue.kind === 'pulse') return inHand(cue.at);
  return cue.kind === 'move' && (cue.from === deck && inHand(cue.to) || inHand(cue.from) && cue.to === deck);
}

export function playRedraw(before: PlayerView, after: PlayerView, playerId: string,
  start: Anchors, end: Anchors, layer: HTMLElement) {
  const player = before.players[playerId];
  if (!player) return [];
  const known = player.id === before.viewerId;
  const count = known ? Math.min(player.hand.length, 8) : Math.min(player.handCount, 4);
  const to = seatAnchor('deck', playerId);
  const outgoing = Array.from({ length: count }, (_, i) => {
    const card = known ? player.hand[i] : undefined;
    const from = card ? cardAnchor('hand', card) : seatAnchor('hand', playerId);
    return playCue({ kind: 'move', from, to, card }, start, end, layer, i * motionTiming.moveStaggerMs, true);
  }).filter((motion): motion is Animation => !!motion);
  return [...outgoing, ...playOpeningDeal(after, end, layer, playerId,
    motionTiming.cardFlightMs + Math.max(0, count - 1) * motionTiming.moveStaggerMs * .5)];
}
