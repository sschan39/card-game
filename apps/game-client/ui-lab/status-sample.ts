import type { CardView, DepartureVisualView, PlayerView } from '@card-game/protocol';
import { OPPONENT, YOU, piece, previewRoom, type Density } from './preview-match';
import { createSample } from './sample-player';
import type { SampleSeat } from './stack-sample';

export const statusSamples = {
  attachment: 'Attach, transfer, and detach',
  expiry: 'Overlapping statuses and partial prevention',
  scorch: 'Scorch, combat death, and Scorch death',
  destroy: 'Destroy a creature',
  sacrifice: 'Sacrifice a creature',
  exile: 'Exile a creature',
  bounce: 'Return a creature to hand',
} as const;
export type StatusSample = keyof typeof statusSamples;

export function statusSample(density: Density, seat: SampleSeat, sample: StatusSample) {
  const initial = previewRoom(density, 'player');
  initial.stack = [];
  const [wolf, other, doomed] = initial.battlefield.filter(card => card.state.controllerId === YOU && card.cardTypes.includes('Creature'));
  if (seat === 'opponent') {
    initial.viewerId = OPPONENT;
    initial.players[YOU].hand = [];
  }
  const item = (id: string, name: string) => piece([id, name, 'yellow'], 'Artifact', YOU, 'sample-' + id);
  const sword = item('worlds-flameblade', 'Worlds Flameblade');
  const staff = item('ice-dragon-staff', 'Ice Dragon Staff');
  if (sample === 'attachment') {
    initial.battlefield.push(sword, staff);
    wolf.state.counters.scorch = 1;
  }
  const storyboard = createSample(initial);
  const get = (view: PlayerView, card: CardView) => view.battlefield.find(value => value.uuid === card.uuid)!;
  const ref = (card: CardView) => ({ kind: 'permanent' as const, cardUuid: card.uuid, zoneRevision: card.state.zoneRevision ?? 0 });
  const depart = (view: PlayerView, card: CardView, zone: DepartureVisualView['destination']) => {
    const moved = { ...get(view, card), state: { ...get(view, card).state, zone, zoneRevision: 1 } };
    view.battlefield = view.battlefield.filter(value => value.uuid !== card.uuid);
    const player = view.players[card.state.ownerId];
    if (zone === 'hand') {
      if (view.viewerId === player.id) player.hand.push(moved);
      player.handCount++;
    } else player[zone].push(moved);
  };

  if (sample === 'attachment') {
    const link = (view: PlayerView, tool: CardView, host?: CardView) => {
      get(view, tool).state.attachedTo = host?.uuid;
      get(view, tool).state.attachedToRevision = host?.state.zoneRevision;
    };
    storyboard.add(0, next => { link(next, sword, wolf); link(next, staff, wolf); });
    storyboard.add(800, next => link(next, sword, other));
    storyboard.add(800, next => link(next, staff));
  } else if (sample === 'expiry') {
    storyboard.add(0, next => {
      const card = get(next, wolf);
      card.power = 5;
      card.state.counters = { 'charge': 1, scorch: 1 };
      card.effects = [{ kind: 'stats', power: 2, toughness: 0, duration: 'turn' },
        { kind: 'shield', amount: 4, duration: 'turn' }, { kind: 'restriction', action: 'block', duration: 'turn' }];
    });
    storyboard.add(840, next => {
      const shield = get(next, wolf).effects?.find(effect => effect.kind === 'shield');
      if (shield) shield.amount = 2;
    }, { feedback: [{ kind: 'prevented', amount: 2, target: ref(wolf) }] });
    storyboard.add(820, next => {
      get(next, wolf).power = 3;
      get(next, wolf).effects = [];
      get(next, wolf).state.counters = {};
    });
  } else if (sample === 'scorch') {
    storyboard.add(0, next => {
      get(next, wolf).state.counters.scorch = 1;
      get(next, other).state.counters.scorch = 1;
    }, { effectVisuals: [wolf, other].map(card => ({ kind: 'counter', color: 'red', target: ref(card) })) });
    const enemy = initial.battlefield.find(card => card.state.controllerId === OPPONENT && card.cardTypes.includes('Creature'))!;
    storyboard.add(840, next => depart(next, wolf, 'graveyard'), {
      impacts: [{ combat: true, amount: wolf.toughness, source: ref(enemy), target: ref(wolf) }],
    });
    storyboard.add(820, next => depart(next, other, 'graveyard'), {
      effectVisuals: [{ kind: 'departure', cause: 'scorch', destination: 'graveyard', target: ref(other) }],
    });
  } else {
    const zone = sample === 'bounce' ? 'hand' : sample === 'exile' ? 'exile' : 'graveyard';
    storyboard.add(0, next => depart(next, doomed, zone), {
      effectVisuals: [{ kind: 'departure', cause: sample, destination: zone, target: ref(doomed) }],
      cardMoves: sample === 'bounce' && seat === 'opponent' ? [{
        from: { zone: 'battlefield', playerId: YOU }, to: { zone: 'hand', playerId: YOU }, cardUuid: doomed.uuid,
      }] : undefined,
    });
  }
  return storyboard;
}
