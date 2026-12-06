import type { CardView } from '@card-game/protocol';
import { CREATURE, OPPONENT, SPELL, YOU, piece, previewRoom, type Density } from './preview-match';
import { createSample } from './sample-player';
import type { SampleSeat } from './stack-sample';

export const rhythmSamples = {
  opening: 'Opening deal to match result',
  draw: 'Both players lose',
  frost: 'Arthur’s ice impact',
} as const;
export type RhythmSample = keyof typeof rhythmSamples;

export function rhythmSample(density: Density, seat: SampleSeat, sample: RhythmSample) {
  const initial = previewRoom(density, 'player');
  const viewer = seat === 'caster' ? YOU : OPPONENT;
  initial.viewerId = viewer;
  if (viewer !== YOU) initial.players[YOU].hand = [];
  const spell = initial.stack[initial.stack.length - 1];
  const storyboard = createSample(initial);
  if (sample === 'frost') {
    const arthur = piece(['far-north-dragon-emperor-arthur', 'Far North Dragon Emperor Arthur', 'white'], 'Creature', YOU);
    const victim = initial.battlefield.find(card => card.uuid === CREATURE)!;
    const target = { kind: 'permanent' as const, cardUuid: victim.uuid, zoneRevision: 0 };
    initial.battlefield.push(arthur);
    initial.stack = [{
      uuid: SPELL, type: 'triggered', controllerId: YOU, source: arthur, description: 'Deal 5 damage',
      targets: [{ targetType: 'permanent', cardUuid: victim.uuid, zoneRevision: 0 }],
    }];
    storyboard.add(120, next => {
      next.stack = [];
      next.battlefield = next.battlefield.filter(card => card.uuid !== victim.uuid);
      next.players[OPPONENT].graveyard.push({ ...victim, state: { ...victim.state, zone: 'graveyard', zoneRevision: 1 } });
    }, { impacts: [{ source: { kind: 'stack', stackUuid: SPELL }, target, amount: 5, color: 'white', combat: false }] });
    return storyboard;
  }

  const loss = (playerId: string) => ({ playerId, reason: 'life_total' as const });
  if (sample === 'opening') {
    initial.stack = [];
    initial.status = 'waiting';
    initial.turnNumber = 1;
    const hand: CardView[] = viewer === YOU ? structuredClone(initial.players[YOU].hand)
      : initial.battlefield.filter(card => card.state.ownerId === OPPONENT).slice(0, 5).map(card =>
        ({ ...card, uuid: `rhythm-hand-${card.uuid}`, state: { ...card.state, zone: 'hand' } }));
    for (const player of Object.values(initial.players)) {
      player.hand = [];
      player.handCount = 0;
    }
    storyboard.add(100, next => {
      next.status = 'playing';
      next.openingHand = { kept: false, canRedraw: true };
      next.players[viewer].hand = hand;
      next.players[YOU].handCount = next.players[OPPONENT].handCount = 5;
    }, { opening: true });
    storyboard.add(850, next => {
      if (viewer === YOU) next.players[viewer].hand = hand.map(card => ({
        ...card, uuid: `redrawn-${card.uuid}`, state: { ...card.state, zoneRevision: 1 },
      }));
      next.openingHand = { kept: false, canRedraw: viewer !== YOU };
    }, { feedback: [{ kind: 'mulligan', target: { kind: 'zone', zone: 'deck', playerId: YOU }, amount: 5 }] });
    storyboard.add(1050, next => { next.openingHand = undefined; next.phase = 'stateMainPhase'; });
    storyboard.add(650, next => { next.phase = 'beginCombatStep'; });
    storyboard.add(740, next => {
      next.turnNumber++;
      next.activeTurnPlayerId = OPPONENT;
      next.priorityPlayerId = OPPONENT;
      next.phase = 'stateMainPhase';
    });
    storyboard.add(750, next => {
      next.stack = [spell];
      next.players[OPPONENT].life = 3;
    });
    storyboard.add(760, next => {
      next.stack = [];
      next.players[OPPONENT].life = 0;
      next.status = 'gameOver';
      next.outcome = { type: 'win', winnerId: YOU, losses: [loss(OPPONENT)] };
    }, { impacts: [{ source: { kind: 'stack', stackUuid: SPELL }, target: { kind: 'player', playerId: OPPONENT },
      amount: 3, combat: false, color: 'red' }] });
  } else {
    initial.stack = [];
    storyboard.add(150, next => {
      next.players[YOU].life = next.players[OPPONENT].life = 0;
      next.status = 'gameOver';
      next.outcome = { type: 'draw', losses: [loss(YOU), loss(OPPONENT)] };
    });
  }
  return storyboard;
}
