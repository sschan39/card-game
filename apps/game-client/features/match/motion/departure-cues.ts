import type { DepartureVisualView, PlayerView } from '@card-game/protocol';
import { cardAnchor } from './board-anchors';
import type { BoardCue } from './board-transitions';

type Move = Extract<BoardCue, { kind: 'move' }>;

export function destinationOf(cue: Move): DepartureVisualView['destination'] | undefined {
  if (cue.to.startsWith('hand:') || cue.to.startsWith('hand-seat:')) return 'hand';
  if (cue.to.startsWith('graveyard-seat:')) return 'graveyard';
  if (cue.to.startsWith('exile-seat:')) return 'exile';
}

/** Bounce and exile are identifiable by route. Death causes use the confirmed server event. */
export function routeDepartures(view: PlayerView, cues: readonly BoardCue[]): DepartureVisualView[] {
  const battlefield = new Map(view.battlefield.map(card => [cardAnchor('battlefield', card), card]));
  return cues.flatMap(cue => {
    if (cue.kind !== 'move') return [];
    const destination = destinationOf(cue);
    const card = battlefield.get(cue.from);
    if (!card || (destination !== 'hand' && destination !== 'exile')) return [];
    return [{
      kind: 'departure', cause: destination === 'hand' ? 'bounce' : 'exile', destination,
      target: { kind: 'permanent', cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 },
    }];
  });
}
